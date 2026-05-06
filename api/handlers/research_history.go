package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

type ResearchSession struct {
	ID        string     `json:"id"`
	SessionID string     `json:"session_id"`
	MatterID  NullString `json:"matter_id"`
	MatterTitle NullString `json:"matter_title"`
	Title     string     `json:"title"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

// ListResearchSessions returns all research sessions for the user
func ListResearchSessions(c *gin.Context) {
	userID, _ := c.Get("user_id")
	matterID  := c.Query("matter_id")

	query := `
		SELECT rs.id, rs.session_id, rs.matter_id, m.title,
		       rs.title, rs.created_at, rs.updated_at
		FROM research_sessions rs
		LEFT JOIN matters m ON m.id = rs.matter_id
		WHERE rs.user_id = $1`
	args := []interface{}{userID}
	if matterID != "" {
		args = append(args, matterID)
		query += ` AND rs.matter_id = $2`
	}
	query += ` ORDER BY rs.updated_at DESC LIMIT 50`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch sessions"})
		return
	}
	defer rows.Close()

	var sessions []ResearchSession
	for rows.Next() {
		var s ResearchSession
		rows.Scan(&s.ID, &s.SessionID, &s.MatterID, &s.MatterTitle,
			&s.Title, &s.CreatedAt, &s.UpdatedAt)
		sessions = append(sessions, s)
	}
	if sessions == nil {
		sessions = []ResearchSession{}
	}
	c.JSON(http.StatusOK, gin.H{"sessions": sessions})
}

// GetResearchSession returns all messages for a session
func GetResearchSession(c *gin.Context) {
	userID    := c.MustGet("user_id")
	sessionID := c.Param("session_id")

	rows, err := database.DB.Query(`
		SELECT id, role, content, sources, created_at
		FROM chat_messages
		WHERE user_id = $1 AND session_id = $2
		ORDER BY created_at ASC`,
		userID, sessionID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch messages"})
		return
	}
	defer rows.Close()

	type MsgRow struct {
		ID        string     `json:"id"`
		Role      string     `json:"role"`
		Content   string     `json:"content"`
		Sources   NullString `json:"sources"`
		CreatedAt time.Time  `json:"created_at"`
	}
	var messages []MsgRow
	for rows.Next() {
		var m MsgRow
		rows.Scan(&m.ID, &m.Role, &m.Content, &m.Sources, &m.CreatedAt)
		messages = append(messages, m)
	}
	if messages == nil {
		messages = []MsgRow{}
	}
	c.JSON(http.StatusOK, gin.H{"messages": messages})
}

// SaveResearchSession upserts a session record
func SaveResearchSession(c *gin.Context) {
	userID, _ := c.Get("user_id")
	var req struct {
		SessionID string `json:"session_id" binding:"required"`
		Title     string `json:"title"      binding:"required"`
		MatterID  string `json:"matter_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	sessionUUID, err := uuid.Parse(req.SessionID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid session_id"})
		return
	}

	_, err = database.DB.Exec(`
		INSERT INTO research_sessions (user_id, session_id, title, matter_id)
		VALUES ($1, $2, $3, $4)
		ON CONFLICT (session_id) DO UPDATE SET
			title      = EXCLUDED.title,
			matter_id  = COALESCE(EXCLUDED.matter_id, research_sessions.matter_id),
			updated_at = NOW()`,
		userID, sessionUUID, req.Title, nullStr(req.MatterID),
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to save session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Session saved"})
}

// DeleteResearchSession deletes a session and its messages
func DeleteResearchSession(c *gin.Context) {
	userID    := c.MustGet("user_id")
	sessionID := c.Param("session_id")

	database.DB.Exec(`DELETE FROM chat_messages WHERE user_id = $1 AND session_id = $2`, userID, sessionID)
	database.DB.Exec(`DELETE FROM research_sessions WHERE user_id = $1 AND session_id = $2`, userID, sessionID)
	c.JSON(http.StatusOK, gin.H{"message": "Session deleted"})
}
