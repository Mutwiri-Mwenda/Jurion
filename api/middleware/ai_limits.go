package middleware

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

type aiPlanCfg struct {
	Model           string
	MaxTokens       int
	DailyMessages   int
	MonthlySessions int
}

var aiPlanConfigs = map[string]aiPlanCfg{
	"free": {
		Model:           "gpt-4o-mini",
		MaxTokens:       2000,
		DailyMessages:   4,
		MonthlySessions: 10,
	},
	"starter": {
		Model:           "gpt-4o-mini",
		MaxTokens:       6000,
		DailyMessages:   20,
		MonthlySessions: 100,
	},
	"pro": {
		Model:           "gpt-4o",
		MaxTokens:       12000,
		DailyMessages:   50,
		MonthlySessions: 250,
	},
}

func resolveAICfg(plan string) aiPlanCfg {
	if cfg, ok := aiPlanConfigs[plan]; ok {
		return cfg
	}
	return aiPlanConfigs["free"]
}

// AIConfig injects ai_model, ai_max_tokens and session/message limits into context.
// Does NOT check quotas — use for analyze and draft endpoints.
func AIConfig() gin.HandlerFunc {
	return func(c *gin.Context) {
		cfg := resolveAICfg(c.GetString("plan"))
		c.Set("ai_model", cfg.Model)
		c.Set("ai_max_tokens", cfg.MaxTokens)
		c.Set("ai_monthly_sessions_limit", cfg.MonthlySessions)
		c.Set("ai_daily_messages_limit", cfg.DailyMessages)
		c.Next()
	}
}

// AIChatLimits injects AI config AND enforces the daily message quota.
// The monthly session quota is checked inside Chat() for new sessions only,
// because only the handler knows whether the request starts a new session.
func AIChatLimits() gin.HandlerFunc {
	return func(c *gin.Context) {
		cfg := resolveAICfg(c.GetString("plan"))
		c.Set("ai_model", cfg.Model)
		c.Set("ai_max_tokens", cfg.MaxTokens)
		c.Set("ai_monthly_sessions_limit", cfg.MonthlySessions)
		c.Set("ai_daily_messages_limit", cfg.DailyMessages)

		userID := c.GetString("user_id")
		dayStart := time.Now().UTC().Truncate(24 * time.Hour)

		var dailyCount int
		database.DB.QueryRow(`
			SELECT COUNT(*) FROM chat_messages
			WHERE user_id = $1 AND role = 'user' AND created_at >= $2`,
			userID, dayStart,
		).Scan(&dailyCount)

		if dailyCount >= cfg.DailyMessages {
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error":       "Daily AI message limit reached for your plan",
				"limit":       cfg.DailyMessages,
				"used":        dailyCount,
				"resets_at":   dayStart.Add(24 * time.Hour).Format(time.RFC3339),
				"upgrade_url": "/billing",
			})
			c.Abort()
			return
		}

		c.Set("ai_daily_used", dailyCount)
		c.Next()
	}
}
