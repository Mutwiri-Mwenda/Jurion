package handlers

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"net/http"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/config"
	"github.com/lsk/api/database"
)

type TeamMember struct {
	ID       string `json:"id"`
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	FirmRole string `json:"firm_role"`
	IsActive bool   `json:"is_active"`
	JoinedAt string `json:"joined_at"`
}

// ListTeamMembers returns all members of the caller's firm.
func ListTeamMembers(c *gin.Context) {
	firmID, _ := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)
	if firmIDStr == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No firm associated with your account"})
		return
	}

	rows, err := database.DB.Query(`
		SELECT id, full_name, email, firm_role, is_active, created_at::text
		FROM users
		WHERE firm_id = $1
		ORDER BY
			CASE firm_role WHEN 'owner' THEN 0 WHEN 'senior_associate' THEN 1 ELSE 2 END,
			full_name`,
		firmIDStr,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch team members"})
		return
	}
	defer rows.Close()

	var members []TeamMember
	for rows.Next() {
		var m TeamMember
		rows.Scan(&m.ID, &m.FullName, &m.Email, &m.FirmRole, &m.IsActive, &m.JoinedAt)
		members = append(members, m)
	}
	if members == nil {
		members = []TeamMember{}
	}
	c.JSON(http.StatusOK, gin.H{"members": members, "count": len(members)})
}

// InviteTeamMember creates a placeholder user with an invite token and returns the invite URL.
func InviteTeamMember(c *gin.Context) {
	ownerID, _ := c.Get("user_id")
	firmID, _   := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)
	if firmIDStr == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "No firm associated with your account"})
		return
	}

	var req struct {
		Email    string `json:"email"     binding:"required,email"`
		FirmRole string `json:"firm_role" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))

	validRoles := map[string]bool{"senior_associate": true, "associate": true}
	if !validRoles[req.FirmRole] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "firm_role must be senior_associate or associate"})
		return
	}

	// Check email not already registered as an active user
	var existingID string
	var existingActive bool
	err := database.DB.QueryRow(
		`SELECT id, is_active FROM users WHERE email = $1`, req.Email,
	).Scan(&existingID, &existingActive)

	if err == nil && existingActive {
		c.JSON(http.StatusConflict, gin.H{"error": "A user with this email is already registered"})
		return
	}

	tokenBytes := make([]byte, 32)
	if _, err := rand.Read(tokenBytes); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate invite token"})
		return
	}
	token := hex.EncodeToString(tokenBytes)
	expires := time.Now().Add(48 * time.Hour)

	if err == nil && !existingActive {
		// Update the existing placeholder (re-invite)
		database.DB.Exec(`
			UPDATE users SET
				firm_id        = $1,
				firm_role      = $2,
				invited_by     = $3,
				invite_token   = $4,
				invite_expires = $5
			WHERE id = $6`,
			firmIDStr, req.FirmRole, ownerID, token, expires, existingID,
		)
	} else {
		// Create new placeholder user (is_active = false, no password yet)
		var newID string
		err = database.DB.QueryRow(`
			INSERT INTO users
				(email, password_hash, full_name, role, plan, firm_id, firm_role, invited_by, invite_token, invite_expires, is_active)
			VALUES
				($1, '', 'Invited User', 'advocate', 'free', $2, $3, $4, $5, $6, false)
			RETURNING id`,
			req.Email, firmIDStr, req.FirmRole, ownerID, token, expires,
		).Scan(&newID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create invite: " + err.Error()})
			return
		}
	}

	inviteURL := config.App.FrontendURL + "/join?token=" + token

	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, ip_address)
		VALUES ($1, 'invite_member', 'users', $2)`,
		ownerID, c.ClientIP(),
	)

	c.JSON(http.StatusCreated, gin.H{"invite_url": inviteURL})
}

// UpdateMemberRole changes a team member's firm_role. Owner only.
func UpdateMemberRole(c *gin.Context) {
	ownerID, _ := c.Get("user_id")
	firmID, _   := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	memberID := c.Param("id")
	if _, err := uuid.Parse(memberID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid member ID"})
		return
	}

	var req struct {
		FirmRole string `json:"firm_role" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	validRoles := map[string]bool{"senior_associate": true, "associate": true}
	if !validRoles[req.FirmRole] {
		c.JSON(http.StatusBadRequest, gin.H{"error": "firm_role must be senior_associate or associate"})
		return
	}

	// Prevent owner from demoting themselves
	if memberID == ownerID.(string) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Cannot change your own role"})
		return
	}

	result, err := database.DB.Exec(`
		UPDATE users SET firm_role = $1
		WHERE id = $2 AND firm_id = $3 AND firm_role != 'owner'`,
		req.FirmRole, memberID, firmIDStr,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update role"})
		return
	}
	rows, _ := result.RowsAffected()
	if rows == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Member not found in your firm"})
		return
	}

	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address)
		VALUES ($1, 'update_member_role', 'users', $2, $3)`,
		ownerID, memberID, c.ClientIP(),
	)

	c.JSON(http.StatusOK, gin.H{"message": "Role updated"})
}

// RemoveMemberFromFirm unlinks a member from the firm. Owner only.
func RemoveMemberFromFirm(c *gin.Context) {
	ownerID, _ := c.Get("user_id")
	firmID, _   := c.Get("firm_id")
	firmIDStr, _ := firmID.(string)

	memberID := c.Param("id")
	if _, err := uuid.Parse(memberID); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid member ID"})
		return
	}

	if memberID == ownerID.(string) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Cannot remove yourself from the firm"})
		return
	}

	var isActive bool
	err := database.DB.QueryRow(
		`SELECT is_active FROM users WHERE id = $1 AND firm_id = $2 AND firm_role != 'owner'`,
		memberID, firmIDStr,
	).Scan(&isActive)
	if err == sql.ErrNoRows {
		c.JSON(http.StatusNotFound, gin.H{"error": "Member not found in your firm"})
		return
	}

	if !isActive {
		// Pending invite — delete the placeholder entirely
		database.DB.Exec(`DELETE FROM users WHERE id = $1`, memberID)
	} else {
		// Active member — unlink from firm but keep account
		database.DB.Exec(`
			UPDATE users SET firm_id = NULL, firm_role = 'owner', invited_by = NULL
			WHERE id = $1`,
			memberID,
		)
	}

	database.DB.Exec(`
		INSERT INTO audit_logs (user_id, action, resource, resource_id, ip_address)
		VALUES ($1, 'remove_member', 'users', $2, $3)`,
		ownerID, memberID, c.ClientIP(),
	)

	c.JSON(http.StatusOK, gin.H{"message": "Member removed from firm"})
}
