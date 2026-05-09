package handlers

import (
	"database/sql"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/config"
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

// Register creates a new user account and a firm for them as owner.
func Register(c *gin.Context) {
	var req RegisterRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	var exists bool
	database.DB.QueryRow(
		"SELECT EXISTS(SELECT 1 FROM users WHERE email=$1)", req.Email,
	).Scan(&exists)
	if exists {
		c.JSON(http.StatusConflict, gin.H{"error": "Email already registered"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process password"})
		return
	}

	role := req.Role
	if role == "" || (role != "advocate" && role != "student") {
		role = "advocate"
	}

	tx, err := database.DB.Begin()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to start transaction"})
		return
	}
	defer tx.Rollback()

	// Insert user first (without firm_id)
	var userID string
	err = tx.QueryRow(`
		INSERT INTO users (email, password_hash, full_name, role, plan, lsk_number, firm_role)
		VALUES ($1, $2, $3, $4, 'free', $5, 'owner')
		RETURNING id`,
		req.Email, string(hash), req.FullName, role, nullStr(req.LSKNumber),
	).Scan(&userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create account"})
		return
	}

	// Create firm with owner = this user
	var firmID string
	err = tx.QueryRow(`
		INSERT INTO firms (name, owner_id, plan, email)
		VALUES ($1, $2, 'free', $3)
		RETURNING id`,
		req.FullName+"'s Firm", userID, req.Email,
	).Scan(&firmID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create firm"})
		return
	}

	// Link user to their firm
	_, err = tx.Exec(`UPDATE users SET firm_id = $1 WHERE id = $2`, firmID, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to link firm"})
		return
	}

	if err = tx.Commit(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save account"})
		return
	}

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

// Login authenticates a user and returns a JWT token.
func Login(c *gin.Context) {
	var req LoginRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	var (
		userID         string
		fullName       string
		role           string
		plan           string
		firmID         sql.NullString
		firmRole       sql.NullString
		passwordHash   string
		isActive       bool
		failedAttempts int
		lockedUntil    sql.NullTime
	)

	err := database.DB.QueryRow(`
		SELECT id, full_name, role, plan, firm_id, firm_role, password_hash,
		       is_active, failed_login_attempts, locked_until
		FROM users WHERE email = $1`,
		req.Email,
	).Scan(
		&userID, &fullName, &role, &plan, &firmID, &firmRole,
		&passwordHash, &isActive, &failedAttempts, &lockedUntil,
	)
	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "Invalid email or password"})
		return
	}

	if !isActive {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account suspended. Contact support@jurion.co.ke",
		})
		return
	}

	if lockedUntil.Valid && time.Now().Before(lockedUntil.Time) {
		remaining := time.Until(lockedUntil.Time).Minutes()
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Account locked due to too many failed attempts. " +
				"Try again in " + string(rune(int(remaining))) + " minutes.",
		})
		return
	}

	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(req.Password)); err != nil {
		failedAttempts++
		if failedAttempts >= 5 {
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

	database.DB.Exec(`
		UPDATE users
		SET failed_login_attempts=0, locked_until=NULL,
		    last_login_at=$1, last_login_ip=$2
		WHERE id=$3`,
		time.Now(), c.ClientIP(), userID,
	)

	firmIDStr := ""
	if firmID.Valid {
		firmIDStr = firmID.String
	}
	firmRoleStr := "owner"
	if firmRole.Valid && firmRole.String != "" {
		firmRoleStr = firmRole.String
	}

	// For firm members, use the firm owner's plan so they inherit paid features
	firmPlan := plan
	if firmIDStr != "" {
		database.DB.QueryRow(`
			SELECT COALESCE(o.plan, $2)
			FROM firms f JOIN users o ON o.id = f.owner_id
			WHERE f.id = $1`, firmIDStr, plan,
		).Scan(&firmPlan)
	}

	token, err := helpers.GenerateToken(userID, req.Email, role, plan, firmIDStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
		return
	}

	tokenHash := helpers.HashToken(token)
	database.DB.Exec(`
		INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
		VALUES ($1, $2, $3, $4, $5)`,
		userID, tokenHash, c.ClientIP(),
		c.GetHeader("User-Agent"),
		time.Now().Add(24*time.Hour),
	)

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
			"firm_plan": firmPlan,
			"firm_id":   firmIDStr,
			"firm_role": firmRoleStr,
		},
	})
}

// Logout revokes the current session.
func Logout(c *gin.Context) {
	authHeader := c.GetHeader("Authorization")
	if authHeader != "" && strings.HasPrefix(authHeader, "Bearer ") {
		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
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

// Me returns the current authenticated user including firm context.
func Me(c *gin.Context) {
	userID, _ := c.Get("user_id")

	var (
		id        string
		email     string
		fullName  string
		role      string
		plan      string
		firmID    sql.NullString
		firmRole  sql.NullString
	)

	err := database.DB.QueryRow(`
		SELECT id, email, full_name, role, plan, firm_id, firm_role
		FROM users WHERE id = $1`, userID,
	).Scan(&id, &email, &fullName, &role, &plan, &firmID, &firmRole)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "User not found"})
		return
	}

	firmIDStr := ""
	if firmID.Valid {
		firmIDStr = firmID.String
	}
	firmRoleStr := "owner"
	if firmRole.Valid && firmRole.String != "" {
		firmRoleStr = firmRole.String
	}

	// For firm members, use the firm owner's plan so they inherit paid features
	firmPlan := plan
	if firmIDStr != "" {
		database.DB.QueryRow(`
			SELECT COALESCE(o.plan, $2)
			FROM firms f JOIN users o ON o.id = f.owner_id
			WHERE f.id = $1`, firmIDStr, plan,
		).Scan(&firmPlan)
	}

	c.JSON(http.StatusOK, gin.H{
		"id":        id,
		"email":     email,
		"full_name": fullName,
		"role":      role,
		"plan":      plan,
		"firm_plan": firmPlan,
		"firm_id":   firmIDStr,
		"firm_role": firmRoleStr,
	})
}

// JoinFirm completes registration for an invited user via invite token.
func JoinFirm(c *gin.Context) {
	var req struct {
		Token    string `json:"token"     binding:"required"`
		FullName string `json:"full_name" binding:"required,min=2"`
		Password string `json:"password"  binding:"required,min=8"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	// Look up the placeholder user by invite token
	var (
		userID    string
		email     string
		firmID    string
		firmRole  string
		expires   sql.NullTime
	)
	err := database.DB.QueryRow(`
		SELECT id, email, firm_id, firm_role, invite_expires
		FROM users
		WHERE invite_token = $1 AND is_active = false`,
		req.Token,
	).Scan(&userID, &email, &firmID, &firmRole, &expires)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid or already used invite link"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to validate invite"})
		return
	}

	if expires.Valid && time.Now().After(expires.Time) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invite link has expired"})
		return
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(req.Password), bcrypt.DefaultCost)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to process password"})
		return
	}

	_, err = database.DB.Exec(`
		UPDATE users SET
			full_name      = $1,
			password_hash  = $2,
			is_active      = true,
			invite_token   = NULL,
			invite_expires = NULL
		WHERE id = $3`,
		req.FullName, string(hash), userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to activate account"})
		return
	}

	var plan string
	database.DB.QueryRow(`SELECT COALESCE(plan,'free') FROM users WHERE id = $1`, userID).Scan(&plan)

	token, err := helpers.GenerateToken(userID, email, "advocate", plan, firmID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate token"})
		return
	}

	tokenHash := helpers.HashToken(token)
	database.DB.Exec(`
		INSERT INTO sessions (user_id, token_hash, ip_address, user_agent, expires_at)
		VALUES ($1, $2, $3, $4, $5)`,
		userID, tokenHash, c.ClientIP(),
		c.GetHeader("User-Agent"),
		time.Now().Add(24*time.Hour),
	)

	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, ip_address)
		VALUES ($1, 'join_firm', 'users', $2)`,
		userID, c.ClientIP(),
	)

	// Fetch firm name and owner plan for response
	var firmName, ownerPlan string
	database.DB.QueryRow(`
		SELECT f.name, COALESCE(o.plan, $2)
		FROM firms f JOIN users o ON o.id = f.owner_id
		WHERE f.id = $1`, firmID, plan,
	).Scan(&firmName, &ownerPlan)

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user": gin.H{
			"id":        userID,
			"email":     email,
			"full_name": req.FullName,
			"role":      "advocate",
			"plan":      plan,
			"firm_plan": ownerPlan,
			"firm_id":   firmID,
			"firm_role": firmRole,
			"firm_name": firmName,
		},
	})
}

// GetInviteInfo returns the firm name and inviter for the join page pre-fill.
func GetInviteInfo(c *gin.Context) {
	token := c.Query("token")
	if token == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Token required"})
		return
	}

	var (
		email     string
		firmID    string
		firmRole  string
		invitedBy sql.NullString
		expires   sql.NullTime
	)
	err := database.DB.QueryRow(`
		SELECT email, firm_id, firm_role, invited_by, invite_expires
		FROM users
		WHERE invite_token = $1 AND is_active = false`,
		token,
	).Scan(&email, &firmID, &firmRole, &invitedBy, &expires)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Invalid or expired invite"})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch invite"})
		return
	}

	if expires.Valid && time.Now().After(expires.Time) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invite link has expired"})
		return
	}

	var firmName string
	database.DB.QueryRow(`SELECT name FROM firms WHERE id = $1`, firmID).Scan(&firmName)

	var inviterName string
	if invitedBy.Valid {
		database.DB.QueryRow(`SELECT full_name FROM users WHERE id = $1`, invitedBy.String).Scan(&inviterName)
	}

	c.JSON(http.StatusOK, gin.H{
		"email":       email,
		"firm_name":   firmName,
		"firm_role":   firmRole,
		"invited_by":  inviterName,
		"frontend_url": config.App.FrontendURL,
	})
}
