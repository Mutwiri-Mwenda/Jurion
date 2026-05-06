package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

func ListNotes(c *gin.Context) {
	userID   := c.MustGet("user_id")
	matterID := c.Query("matter_id")

	query := `SELECT id, matter_id, title, content, created_at, updated_at
		FROM notes WHERE user_id = $1`
	args := []interface{}{userID}
	if matterID != "" {
		query += ` AND matter_id = $2`
		args = append(args, matterID)
	}
	query += ` ORDER BY updated_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch notes"})
		return
	}
	defer rows.Close()

	type Note struct {
		ID        string     `json:"id"`
		MatterID  NullString `json:"matter_id"`
		Title     string     `json:"title"`
		Content   string     `json:"content"`
		CreatedAt time.Time  `json:"created_at"`
		UpdatedAt time.Time  `json:"updated_at"`
	}
	var notes []Note
	for rows.Next() {
		var n Note
		rows.Scan(&n.ID, &n.MatterID, &n.Title, &n.Content, &n.CreatedAt, &n.UpdatedAt)
		notes = append(notes, n)
	}
	if notes == nil { notes = []Note{} }
	c.JSON(http.StatusOK, gin.H{"notes": notes})
}

func CreateNote(c *gin.Context) {
	userID := c.MustGet("user_id")
	var req struct {
		MatterID string `json:"matter_id"`
		Title    string `json:"title"`
		Content  string `json:"content"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Title == "" { req.Title = "Untitled" }

	var id string
	err := database.DB.QueryRow(`
		INSERT INTO notes (user_id, matter_id, title, content)
		VALUES ($1, $2, $3, $4) RETURNING id`,
		userID, nullStr(req.MatterID), req.Title, req.Content,
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create note"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": id, "message": "Note created"})
}

func UpdateNote(c *gin.Context) {
	userID := c.MustGet("user_id")
	id     := c.Param("id")
	var req struct {
		Title   string `json:"title"`
		Content string `json:"content"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	_, err := database.DB.Exec(`
		UPDATE notes SET title=$1, content=$2, updated_at=NOW()
		WHERE id=$3 AND user_id=$4`,
		req.Title, req.Content, id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update note"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Note updated"})
}

func DeleteNote(c *gin.Context) {
	userID := c.MustGet("user_id")
	id     := c.Param("id")
	database.DB.Exec(`DELETE FROM notes WHERE id=$1 AND user_id=$2`, id, userID)
	c.JSON(http.StatusOK, gin.H{"message": "Note deleted"})
}
