package middleware

import (
	"net/http"
	"sync"
	"time"

	"github.com/gin-gonic/gin"
)

type rateLimiterEntry struct {
	requests []time.Time
	mu       sync.Mutex
}

var limiters = struct {
	sync.RWMutex
	entries map[string]*rateLimiterEntry
}{entries: make(map[string]*rateLimiterEntry)}

func getEntry(key string) *rateLimiterEntry {
	limiters.RLock()
	entry, ok := limiters.entries[key]
	limiters.RUnlock()
	if ok {
		return entry
	}
	limiters.Lock()
	entry = &rateLimiterEntry{}
	limiters.entries[key] = entry
	limiters.Unlock()
	return entry
}

// RateLimit limits requests per IP
// maxRequests: max number of requests allowed
// window: time window for the limit
func RateLimit(maxRequests int, window time.Duration) gin.HandlerFunc {
	return func(c *gin.Context) {
		key := c.ClientIP()
		entry := getEntry(key)

		entry.mu.Lock()
		defer entry.mu.Unlock()

		now := time.Now()
		var recent []time.Time
		for _, t := range entry.requests {
			if now.Sub(t) < window {
				recent = append(recent, t)
			}
		}

		if len(recent) >= maxRequests {
			c.Header("Retry-After", "60")
			c.JSON(http.StatusTooManyRequests, gin.H{
				"error": "Too many requests. Please wait before trying again.",
			})
			c.Abort()
			return
		}

		entry.requests = append(recent, now)
		c.Next()
	}
}