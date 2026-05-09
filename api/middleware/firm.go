package middleware

import (
	"database/sql"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

// FirmContext loads firm_id and firm_role from DB after JWT auth resolves user_id.
// Solo users (no firm) get firm_role = "owner" for backward compatibility.
func FirmContext() gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, _ := c.Get("user_id")

		var firmID sql.NullString
		var firmRole sql.NullString
		database.DB.QueryRow(
			`SELECT firm_id, firm_role FROM users WHERE id = $1`, userID,
		).Scan(&firmID, &firmRole)

		if firmID.Valid && firmID.String != "" {
			c.Set("firm_id", firmID.String)
		} else {
			c.Set("firm_id", "")
		}

		role := "owner"
		if firmRole.Valid && firmRole.String != "" {
			role = firmRole.String
		}
		c.Set("firm_role", role)

		c.Next()
	}
}

// FirmOwnerOnly aborts with 403 if the requesting user is not a firm owner.
func FirmOwnerOnly() gin.HandlerFunc {
	return func(c *gin.Context) {
		firmRole, _ := c.Get("firm_role")
		if firmRole != "owner" {
			c.JSON(http.StatusForbidden, gin.H{"error": "Only firm owners can perform this action"})
			c.Abort()
			return
		}
		c.Next()
	}
}
