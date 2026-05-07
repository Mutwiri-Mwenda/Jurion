package middleware

import (
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/helpers"
)

// AuthRequired validates JWT token and sets user context
func AuthRequired() gin.HandlerFunc {
	return func(c *gin.Context) {
		authHeader := c.GetHeader("Authorization")
		if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Authorization token required",
			})
			c.Abort()
			return
		}

		tokenStr := strings.TrimPrefix(authHeader, "Bearer ")

		// Parse and validate token
		claims, err := helpers.ParseToken(tokenStr)
		if err != nil {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Invalid or expired token",
			})
			c.Abort()
			return
		}

		// Check session is not revoked in database
		tokenHash := helpers.HashToken(tokenStr)
		var revoked bool
		err = database.DB.QueryRow(
			"SELECT revoked FROM sessions WHERE token_hash = $1",
			tokenHash,
		).Scan(&revoked)

		if err != nil || revoked {
			c.JSON(http.StatusUnauthorized, gin.H{
				"error": "Session expired. Please login again.",
			})
			c.Abort()
			return
		}

		// Set user info in context for handlers to use.
		// Plan is read from the DB so it reflects upgrades without requiring re-login.
		c.Set("user_id", claims.UserID)
		c.Set("email", claims.Email)
		c.Set("role", claims.Role)
		c.Set("firm_id", claims.FirmID)

		var currentPlan string
		if dbErr := database.DB.QueryRow(
			"SELECT COALESCE(plan,'free') FROM users WHERE id = $1", claims.UserID,
		).Scan(&currentPlan); dbErr == nil {
			// Normalise legacy plan names that pre-date the free/starter/pro scheme
			if currentPlan == "advocate" || currentPlan == "student" || currentPlan == "" {
				currentPlan = "free"
			}
			c.Set("plan", currentPlan)
		} else {
			c.Set("plan", claims.Plan) // fallback to JWT claim
		}

		c.Next()
	}
}

// RequireRole checks user has specific role
func RequireRole(roles ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		userRole, _ := c.Get("role")
		for _, role := range roles {
			if userRole == role {
				c.Next()
				return
			}
		}
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Insufficient permissions",
		})
		c.Abort()
	}
}

// RequirePlan checks user has required plan
func RequirePlan(plans ...string) gin.HandlerFunc {
	return func(c *gin.Context) {
		userPlan, _ := c.Get("plan")
		for _, plan := range plans {
			if userPlan == plan {
				c.Next()
				return
			}
		}
		c.JSON(http.StatusForbidden, gin.H{
			"error": "Please upgrade your plan to access this feature",
		})
		c.Abort()
	}
}