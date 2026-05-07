package routes

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"github.com/lsk/api/handlers"
	"github.com/lsk/api/middleware"
)

func Setup(r *gin.Engine) {

	// Health check
	r.GET("/health", func(c *gin.Context) {
		if err := database.DB.Ping(); err != nil {
			c.JSON(http.StatusServiceUnavailable, gin.H{"status": "unhealthy", "error": err.Error()})
			return
		}
		c.JSON(http.StatusOK, gin.H{"status": "healthy", "service": "jurion-api", "time": time.Now().Format(time.RFC3339)})
	})

	// ── Auth ─────────────────────────────────────────────
	auth := r.Group("/auth")
	auth.Use(middleware.RateLimit(10, time.Minute))
	{
		auth.POST("/register",       handlers.Register)
		auth.GET("/google",          handlers.GoogleLogin)
		auth.GET("/google/callback", handlers.GoogleCallback)
		auth.POST("/login", handlers.Login)
		auth.POST("/logout", middleware.AuthRequired(), handlers.Logout)
		auth.GET("/me", middleware.AuthRequired(), handlers.Me)
	}

	// ── Research ─────────────────────────────────────────
	research := r.Group("/research")
	research.Use(middleware.AuthRequired())
	research.Use(middleware.RateLimit(60, time.Minute))
	{
		research.POST("/search", middleware.Audit("search", "judgments"), handlers.Search)
		research.POST("/chat",   middleware.AIChatLimits(), middleware.Audit("chat", "judgments"), handlers.Chat)
		research.GET("/judgments/:id", middleware.Audit("read", "judgments"), handlers.GetJudgment)
		research.POST("/analyze", middleware.AIConfig(), handlers.AnalyzeCase)
		research.POST("/legislation/search", handlers.SearchLegislation)
		research.GET("/sessions",               handlers.ListResearchSessions)
		research.POST("/sessions",              handlers.SaveResearchSession)
		research.GET("/sessions/:session_id",   handlers.GetResearchSession)
		research.DELETE("/sessions/:session_id",handlers.DeleteResearchSession)
	}

	// ── Dashboard ────────────────────────────────────────
	dashboard := r.Group("/dashboard")
	dashboard.Use(middleware.AuthRequired())
	{
		dashboard.GET("/stats", handlers.GetDashboardStats)
	}

	// ── Clients ──────────────────────────────────────────
	clients := r.Group("/clients")
	clients.Use(middleware.AuthRequired())
	clients.Use(middleware.RateLimit(60, time.Minute))
	{
		clients.GET("",      handlers.ListClients)
		clients.POST("",     handlers.CreateClient)
		clients.GET("/lookup", handlers.LookupClientByID)
		clients.GET("/:id",  handlers.GetClient)
		clients.PUT("/:id",  handlers.UpdateClient)
	}

	// ── Matters ──────────────────────────────────────────
	matters := r.Group("/matters")
	matters.Use(middleware.AuthRequired())
	matters.Use(middleware.RateLimit(60, time.Minute))
	{
		matters.GET("",      handlers.ListMatters)
		matters.POST("",     handlers.CreateMatter)
		matters.GET("/:id",  handlers.GetMatter)
		matters.PUT("/:id",  handlers.UpdateMatter)
		matters.PATCH("/:id/close",              handlers.CloseMatter)
		matters.GET("/:id/parties",              handlers.ListMatterParties)
		matters.POST("/:id/parties",             handlers.AddMatterParty)
		matters.DELETE("/:id/parties/:party_id", handlers.DeleteMatterParty)
	}

	// ── Invoices ─────────────────────────────────────────
	invoices := r.Group("/invoices")
	invoices.Use(middleware.AuthRequired())
	invoices.Use(middleware.RateLimit(60, time.Minute))
	{
		invoices.GET("",          handlers.ListInvoices)
		invoices.POST("",         handlers.CreateInvoice)
		invoices.GET("/:id",      handlers.GetInvoice)
		invoices.POST("/:id/pay",    handlers.MarkInvoicePaid)
		invoices.PATCH("/:id/status", handlers.UpdateInvoiceStatus)
		invoices.DELETE("/:id", handlers.DeleteInvoice)
	}

	// ── Client Portal ───────────────────────────────────────
	r.POST("/portal/login", handlers.PortalLogin)
	portal := r.Group("/portal")
	portal.Use(handlers.PortalAuthRequired())
	{
		portal.GET("/me",        handlers.PortalMe)
		portal.GET("/matters",   handlers.PortalMatters)
		portal.GET("/invoices",  handlers.PortalInvoices)
		portal.GET("/documents", handlers.PortalDocuments)
		portal.GET("/events",    handlers.PortalEvents)
		portal.GET("/messages",  handlers.PortalMessages)
		portal.POST("/messages", handlers.PortalSendMessage)
	}

	// Advocate ↔ client messaging
	clientMsg := r.Group("/clients")
	clientMsg.Use(middleware.AuthRequired())
	{
		clientMsg.POST("/:id/invite",   handlers.PortalInvite)
		clientMsg.GET("/:id/messages",  handlers.AdvocateGetMessages)
		clientMsg.POST("/:id/messages", handlers.AdvocateSendMessage)
	}

	// ── Documents ───────────────────────────────────────────
	docs := r.Group("/documents")
	docs.Use(middleware.AuthRequired())
	{
		docs.GET("",          handlers.ListDocuments)
		docs.POST("/upload",  handlers.UploadDocument)
		docs.GET("/:id/download", handlers.DownloadDocument)
		docs.DELETE("/:id",   handlers.DeleteDocument)
	}

	// ── Drafting ─────────────────────────────────────────────
	drafting := r.Group("/drafting")
	drafting.Use(middleware.AuthRequired())
	{
		drafting.GET("/templates",  handlers.ListDocumentTemplates)
		drafting.POST("/draft",     middleware.AIConfig(), handlers.DraftDocument)
	}

	// ── Financials ──────────────────────────────────────────
	financials := r.Group("/financials")
	financials.Use(middleware.AuthRequired())
	{ financials.GET("", handlers.GetFinancials) }

	// ── Notes ───────────────────────────────────────────────
	notes := r.Group("/notes")
	notes.Use(middleware.AuthRequired())
	{
		notes.GET("",       handlers.ListNotes)
		notes.POST("",      handlers.CreateNote)
		notes.PUT("/:id",   handlers.UpdateNote)
		notes.DELETE("/:id",handlers.DeleteNote)
	}

	// ── Tasks ───────────────────────────────────────────────
	tasks := r.Group("/tasks")
	tasks.Use(middleware.AuthRequired())
	tasks.Use(middleware.RateLimit(60, time.Minute))
	{
		tasks.GET("",      handlers.ListTasks)
		tasks.POST("",     handlers.CreateTask)
		tasks.PUT("/:id",  handlers.UpdateTask)
		tasks.DELETE("/:id", handlers.DeleteTask)
	}

	

	// ── Calendar ─────────────────────────────────────────
	calendar := r.Group("/events")
	calendar.Use(middleware.AuthRequired())
	calendar.Use(middleware.RateLimit(60, time.Minute))
	{
		calendar.GET("",        handlers.ListEvents)
		calendar.POST("",       handlers.CreateEvent)
		calendar.PUT("/:id",    handlers.UpdateEvent)
		calendar.DELETE("/:id", handlers.DeleteEvent)
	}

	// ── Billing ──────────────────────────────────────────
	billing := r.Group("/billing")
	{
		// Public — no auth needed for webhook
		billing.POST("/webhook", handlers.PaystackWebhook)

		// Protected
		billing.Use(middleware.AuthRequired())
		billing.GET("/plans",        handlers.GetPlans)
		billing.GET("/subscription", handlers.GetSubscription)
		billing.GET("/verify",       handlers.VerifyPayment)
		billing.POST("/initialize",  handlers.InitializePayment)
		billing.POST("/cancel",      handlers.CancelSubscription)
	}
	// ── Tabular Review ───────────────────────────────────
        tr := r.Group("/tabular-reviews")
        tr.Use(middleware.AuthRequired())
        {
                tr.POST("",                       handlers.CreateTabularReview)
                tr.GET("",                        handlers.ListTabularReviews)
                tr.GET("/:id",                    handlers.GetTabularReview)
                tr.DELETE("/:id",                 handlers.DeleteTabularReview)
                tr.POST("/:id/documents",         handlers.UploadTabularReviewDocument)
                tr.POST("/:id/columns",           handlers.AddTabularReviewColumn)
                tr.DELETE("/:id/columns/:col_id", handlers.DeleteTabularReviewColumn)
                tr.POST("/:id/extract",           handlers.ExtractTabularReview)
                tr.GET("/:id/status",             handlers.GetTabularReviewStatus)
        }
}