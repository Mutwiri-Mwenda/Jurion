package main

import (
	"log"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/config"
	"github.com/lsk/api/database"
	"github.com/lsk/api/middleware"
	"github.com/lsk/api/routes"
)

func main() {
	// Load config from .env
	config.Load()

	// Connect to database
	database.Connect()
	defer database.Close()

	// Set Gin mode
	if config.App.Env == "production" {
		gin.SetMode(gin.ReleaseMode)
	}

	// Create router
	r := gin.New()

	// Global middleware
	r.Use(gin.Logger())
	r.Use(gin.Recovery())
	r.Use(middleware.SecurityHeaders())
	r.Use(middleware.CORS())

	// Register all routes
	routes.Setup(r)

	// Start server
	log.Printf("Jurion API starting on port %s [%s]", config.App.Port, config.App.Env)
	if err := r.Run(":" + config.App.Port); err != nil {
		log.Fatalf("Failed to start server: %v", err)
	}
}