package handlers

import (
	"fmt"
	"net/http"
	"time"
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

type TaskRow struct {
	ID          string     `json:"id"`
	MatterID    NullString `json:"matter_id"`
	MatterTitle NullString `json:"matter_title"`
	UserID      string     `json:"user_id"`
	Title       string     `json:"title"`
	Description NullString `json:"description"`
	Priority    string     `json:"priority"`
	Status      string     `json:"status"`
	DueDate     NullString `json:"due_date"`
	CompletedAt NullString `json:"completed_at"`
	CreatedAt   time.Time  `json:"created_at"`
}

func ListTasks(c *gin.Context) {
	userID, _ := c.Get("user_id")
	status   := c.Query("status")
	matterID := c.Query("matter_id")

	query := `
		SELECT t.id, t.matter_id, m.title, t.user_id,
		       t.title, t.description, t.priority, t.status,
		       t.due_date::text, t.completed_at::text, t.created_at
		FROM tasks t
		LEFT JOIN matters m ON m.id = t.matter_id
		WHERE t.user_id = $1`
	args := []interface{}{userID}

	if status != "" {
		args = append(args, status)
		query += fmt.Sprintf(` AND t.status = $%d`, len(args))
	}
	if matterID != "" {
		args = append(args, matterID)
		query += fmt.Sprintf(` AND t.matter_id = $%d`, len(args))
	}
	query += ` ORDER BY
		CASE t.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,
		t.due_date ASC NULLS LAST, t.created_at DESC`

	rows, err := database.DB.Query(query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to fetch tasks"})
		return
	}
	defer rows.Close()

	var tasks []TaskRow
	for rows.Next() {
		var t TaskRow
		rows.Scan(&t.ID, &t.MatterID, &t.MatterTitle, &t.UserID,
			&t.Title, &t.Description, &t.Priority, &t.Status,
			&t.DueDate, &t.CompletedAt, &t.CreatedAt)
		tasks = append(tasks, t)
	}
	if tasks == nil {
		tasks = []TaskRow{}
	}
	c.JSON(http.StatusOK, gin.H{"tasks": tasks})
}

func CreateTask(c *gin.Context) {
	userID, _ := c.Get("user_id")
	var req struct {
		MatterID    string `json:"matter_id"`
		Title       string `json:"title" binding:"required"`
		Description string `json:"description"`
		Priority    string `json:"priority"`
		DueDate     string `json:"due_date"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Priority == "" {
		req.Priority = "normal"
	}

	id := uuid.New()
	_, err := database.DB.Exec(`
		INSERT INTO tasks (id, user_id, matter_id, title, description, priority, due_date)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		id, userID,
		nullStr(req.MatterID), req.Title, nullStr(req.Description),
		req.Priority, nullStr(req.DueDate),
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to create task"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "message": "Task created"})
}

func UpdateTask(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid task ID"})
		return
	}
	var req struct {
		Title       string `json:"title"`
		Description string `json:"description"`
		Priority    string `json:"priority"`
		Status      string `json:"status"`
		DueDate     string `json:"due_date"`
		MatterID    string `json:"matter_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	_, err := database.DB.Exec(`
		UPDATE tasks SET
			title       = COALESCE(NULLIF($1,''), title),
			description = COALESCE(NULLIF($2,''), description),
			priority    = COALESCE(NULLIF($3,''), priority),
			status      = COALESCE(NULLIF($4,''), status),
			due_date    = COALESCE(NULLIF($5,'')::timestamp, due_date),
			matter_id   = COALESCE(NULLIF($6,'')::uuid, matter_id),
			completed_at = CASE WHEN $4 = 'done' THEN NOW() ELSE completed_at END,
			updated_at  = NOW()
		WHERE id = $7 AND user_id = $8`,
		req.Title, req.Description, req.Priority, req.Status,
		req.DueDate, req.MatterID, id, userID,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update task"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Task updated"})
}

func DeleteTask(c *gin.Context) {
	userID, _ := c.Get("user_id")
	id := c.Param("id")
	if _, err := uuid.Parse(id); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Invalid task ID"})
		return
	}
	_, err := database.DB.Exec(`DELETE FROM tasks WHERE id = $1 AND user_id = $2`, id, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to delete task"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"message": "Task deleted"})
}
