package handlers

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
	"golang.org/x/crypto/bcrypt"
)

type RegisterRequest struct {
	Email     string `json:"email"      binding:"required,email"`
	Password  string `json:"password"   binding:"required,min=8"`
	FullName  string `json:"full_name"  binding:"required,min=2"`
	Role      string `json:"role"`
	LSKNumber string `json:"lsk_number"`
}

type LoginRequest struct {
	Email    string `json:"email"    binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

// Register creates a new user account
func Register(c *gin.Context) {
	var req RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Normalize email
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	// Check email already exists
	var exists bool
	database.DB.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM users WHERE email=$1)", req.Email,
	).Scan(&exists)
	if exists {
		c.JSON(http.StatusConflict, gin.H{"error": "Email already registered"})
		return
	}

	// Hash password with bcrypt
	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process password"})
		return
	}

	// Set defaults
	role := req.Role
	if role == "" || (role != "advocate" && role != "student") {
		role = "advocate"
	}
	plan := "advocate"
	if role == "student" {
		plan = "student"
	}

	// Insert user
	var userID string
	err = database.DB.QueryRow(`
		INSERT INTO users (email, password_hash, full_name, role, plan, lsk_number)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`,
		req.Email, string(hash), req.FullName, role, plan, req.LSKNumber,
	).Scan(&userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create account"})
		return
	}

	// Audit log
	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, ip_address)
		VALUES ($1, 'register', 'users', $2)`,
		userID, c.ClientIP(),
	)

	c.JSON(http.StatusCreated, gin.H{
		"message": "Account created successfully. Please login.",
		"user_id": userID,
	})
}

// Login authenticates a user and returns a JWT token
func Login(c *gin.Context) {
	var req LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	// Fetch user record
	var (
		userID        string
		fullName      string
		role          string
		plan          string
		firmID        sql.NullString
		passwordHash  string
		isActive      bool
		failedAttempts int
		lockedUntil   sql.NullTime
	)

	err := database.DB.QueryRow(`
		SELECT id, full_name, role, plan, firm_id, password_hash,
		       is_active, failed_login_attempts, locked_until
		FROM users WHERE email = $1`,
		req.Email,
	).Scan(
		&userID, &fullName, &role, &plan, &firmID,
		&passwordHash, &isActive, &failedAttempts, &lockedUntil,
	)

	// Always return same error — don't reveal if email exists
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid email or password"})
		return
	}

	// Check account active
	if !isActive {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account suspended. Contact support@jurion.co.ke",
		})
		return
	}

	// Check account lockout
	if lockedUntil.Valid && time.Now().Before(lockedUntil.Time) {
		remaining := time.Until(lockedUntil.Time).Minutes()
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account locked due to too many failed attempts. " +
				"Try again in " + string(rune(int(remaining))) + " minutes.",
		})
		return
	}

	// Verify password
	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		// Increment failed attempts
		failedAttempts++
		if failedAttempts >= 5 {
			// Lock for 15 minutes after 5 failed attempts
			database.DB.Exec(`
				UPDATE users SET failed_login_attempts=$1, locked_until=$2 WHERE id=$3`,
				failedAttempts, time.Now().Add(15*time.Minute), userID,
			)
		} else {
			database.DB.Exec(`
				UPDATE users SET failed_login_attempts=$1 WHERE id=$2`,
				failedAttempts, userID,
			)
		}
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid email or password"})
		return
	}

	// Reset failed attempts on successful login
	database.DB.Exec(`
		UPDATE users
		SET failed_login_attempts=0, locked_until=NULL,
		    last_login_at=$1, last_login_ip=$2
		WHERE id=$3`,
		time.Now(), c.ClientIP(), userID,
	)

	// Generate JWT token
	firmIDStr := ""
	if firmID.Valid {
		firmIDStr = firmID.String
	}
	token, err := helpers.GenerateToken(userID, req.Email, role, plan, firmIDStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
		return
	}

	// Save session in database
	tokenHash := helpers.HashToken(token)
	database.DB.Exec(`
		INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
		VALUES ($1, $2, $3, $4, $5)`,
		userID, tokenHash, c.ClientIP(),
		c.GetHeader("User-Agent"),
		time.Now().Add(24*time.Hour),
	)

	// Audit log
	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, ip_address)
		VALUES ($1, 'login', 'sessions', $2)`,
		userID, c.ClientIP(),
	)

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user": gin.H{
			"id":        userID,
			"email":     req.Email,
			"full_name": fullName,
			"role":      role,
			"plan":      plan,
			"firm_id":   firmIDStr,
		},
	})
}

// Logout revokes the current session
func Logout(c *gin.Context) {
	authHeader := c.GetHeader("Authorization")
	if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr  := strings.TrimPrefix(authHeader, "Bearer ")
		tokenHash := helpers.HashToken(tokenStr)
		database.DB.Exec(`
			UPDATE sessions SET revoked=TRUE, revoked_at=$1
			WHERE token_hash=$2`,
			time.Now(), tokenHash,
		)
	}

	userID, _ := c.Get("user_id")
	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, ip_address)
		VALUES ($1, 'logout', 'sessions', $2)`,
		userID, c.ClientIP(),
	)

	c.JSON(http.StatusOK, gin.H{"message": "Logged out successfully"})
}

// Me returns the current authenticated user
func Me(c *gin.Context) {
	userID, _ := c.Get("user_id")

	var user struct {
		ID        string         `json:"id"`
		Email     string         `json:"email"`
		FullName  string         `json:"full_name"`
		Role      string         `json:"role"`
		Plan      string         `json:"plan"`
		LSKNumber sql.NullString `json:"lsk_number"`
		FirmID    sql.NullString `json:"firm_id"`
		CreatedAt time.Time      `json:"created_at"`
	}

	err := database.DB.QueryRow(`
		SELECT id, email, full_name, role, plan, lsk_number, firm_id, created_at
		FROM users WHERE id = $1`, userID,
	).Scan(
		&user.ID, &user.Email, &user.FullName,
		&user.Role, &user.Plan, &user.LSKNumber,
		&user.FirmID, &user.CreatedAt,
	)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	c.JSON(http.StatusOK, user)
}