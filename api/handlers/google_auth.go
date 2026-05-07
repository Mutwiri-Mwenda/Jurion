package handlers

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"os"
	"time"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
	"golang.org/x/crypto/bcrypt"
	"golang.org/x/oauth2"
	"golang.org/x/oauth2/google"
)

func googleOAuthConf() *oauth2.Config {
	apiURL := os.Getenv("API_URL")
	if apiURL == "" {
		apiURL = "http://localhost:8080"
	}
	return &oauth2.Config{
		ClientID:     os.Getenv("GOOGLE_CLIENT_ID"),
		ClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"),
		RedirectURL:  apiURL + "/auth/google/callback",
		Scopes:       []string{"openid", "email", "profile"},
		Endpoint:     google.Endpoint,
	}
}

const oauthStateString = "jurion-oauth-state"

type GoogleUser struct {
	ID            string `json:"id"`
	Email         string `json:"email"`
	VerifiedEmail bool   `json:"verified_email"`
	Name          string `json:"name"`
	Picture       string `json:"picture"`
}

func GoogleLogin(c *gin.Context) {
	url := googleOAuthConf().AuthCodeURL(oauthStateString)
	c.Redirect(http.StatusTemporaryRedirect, url)
}

func GoogleCallback(c *gin.Context) {
	state := c.Query("state")
	if state != oauthStateString {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid OAuth state"})
		return
	}

	conf := googleOAuthConf()
	code := c.Query("code")
	token, err := conf.Exchange(context.Background(), code)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to exchange token"})
		return
	}

	// Get user info from Google
	client := conf.Client(context.Background(), token)
	resp, err := client.Get("https://www.googleapis.com/oauth2/v2/userinfo")
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to get user info"})
		return
	}
	defer resp.Body.Close()

	body, _ := io.ReadAll(resp.Body)
	var googleUser GoogleUser
	json.Unmarshal(body, &googleUser)

	if googleUser.Email == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Failed to get email from Google"})
		return
	}

	// Check if user exists
	var userID, fullName, role, plan string
	err = database.DB.QueryRow(`
		SELECT id::text, full_name, role, COALESCE(plan,'free')
		FROM users WHERE email = $1`, googleUser.Email,
	).Scan(&userID, &fullName, &role, &plan)

	if err != nil {
		// Create new user
		userID = uuid.New().String()
		// Generate random password for Google users
		randomPass, _ := bcrypt.GenerateFromPassword([]byte(uuid.New().String()), 12)
		err = database.DB.QueryRow(`
			INSERT INTO users (id, email, full_name, password_hash, role, plan)
			VALUES ($1, $2, $3, $4, 'advocate', 'advocate')
			ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
			RETURNING id::text, full_name, role, COALESCE(plan,'free')`,
			userID, googleUser.Email, googleUser.Name, string(randomPass),
		).Scan(&userID, &fullName, &role, &plan)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create user: " + err.Error()})
			return
		}
	}

	// Generate JWT token
	jwtToken, err := helpers.GenerateToken(userID, googleUser.Email, role, plan, "")
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
		return
	}

	// Save session so auth middleware can validate it
	tokenHash := helpers.HashToken(jwtToken)
	database.DB.Exec(`
		INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
		VALUES ($1, $2, $3, $4, $5)`,
		userID, tokenHash, c.ClientIP(),
		c.GetHeader("User-Agent"),
		time.Now().Add(24*time.Hour),
	)

	// Redirect to frontend with token
	frontendURL := os.Getenv("FRONTEND_URL")
	if frontendURL == "" {
		frontendURL = "http://localhost:3000"
	}
	params := url.Values{}
	params.Set("token", jwtToken)
	params.Set("name", fullName)
	params.Set("email", googleUser.Email)
	params.Set("role", role)
	params.Set("plan", plan)
	params.Set("id", userID)
	c.Redirect(http.StatusTemporaryRedirect, frontendURL+"/auth/callback?"+params.Encode())
}
