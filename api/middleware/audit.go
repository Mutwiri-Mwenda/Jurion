package middleware

import (
	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

// Audit logs user actions to the audit_logs table
func Audit(action, resource string) gin.HandlerFunc {
	return func(c *gin.Context) {
		c.Next()

		userID, exists := c.Get("user_id")
		if !exists {
			return
		}

		database.DB.Exec(`
			INSERT INTO audit_logs (user_id, action, resource, ip_address)
			VALUES ($1, $2, $3, $4)`,
			userID, action, resource, c.ClientIP(),
		)
	}
}