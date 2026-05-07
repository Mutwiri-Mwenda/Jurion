package handlers

import (
	"bytes"
	"crypto/hmac"
	"crypto/sha512"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"github.com/lsk/api/database"
)

const paystackBase = "https://api.paystack.co"

func paystackRequest(method, path string, body interface{}) (map[string]interface{}, error) {
	var reqBody io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		reqBody = bytes.NewBuffer(b)
	}
	req, err := http.NewRequest(method, paystackBase+path, reqBody)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+os.Getenv("PAYSTACK_SECRET_KEY"))
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 30 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	var result map[string]interface{}
	json.NewDecoder(resp.Body).Decode(&result)
	return result, nil
}

type PlanLimits struct {
	MaxMatters        int    `json:"max_matters"`
	MaxClients        int    `json:"max_clients"`
	MaxQueries        int    `json:"max_queries"`
	HasCalendar       bool   `json:"has_calendar"`
	HasPortal         bool   `json:"has_portal"`
	HasWorkflow       bool   `json:"has_workflow"`
	AIModel           string `json:"ai_model"`
	AIMaxTokens       int    `json:"ai_max_tokens"`
	AIDailyMessages   int    `json:"ai_daily_messages"`
	AIMonthlySessions int    `json:"ai_monthly_sessions"`
}

func getPlanLimits(planName string) PlanLimits {
	switch planName {
	case "starter":
		return PlanLimits{
			MaxMatters: 10, MaxClients: 10, MaxQueries: -1,
			HasCalendar: false, HasPortal: false, HasWorkflow: false,
			AIModel: "gpt-4o-mini", AIMaxTokens: 6000,
			AIDailyMessages: 20, AIMonthlySessions: 100,
		}
	case "pro":
		return PlanLimits{
			MaxMatters: -1, MaxClients: -1, MaxQueries: -1,
			HasCalendar: true, HasPortal: true, HasWorkflow: true,
			AIModel: "gpt-4o", AIMaxTokens: 12000,
			AIDailyMessages: 50, AIMonthlySessions: 250,
		}
	default: // free
		return PlanLimits{
			MaxMatters: 1, MaxClients: 1, MaxQueries: 4,
			HasCalendar: false, HasPortal: false, HasWorkflow: false,
			AIModel: "gpt-4o-mini", AIMaxTokens: 2000,
			AIDailyMessages: 4, AIMonthlySessions: 10,
		}
	}
}

// GET /billing/plans
func GetPlans(c *gin.Context) {
	rows, err := database.DB.Query(`
		SELECT id, name, code, amount, interval, description
		FROM plans WHERE is_active = TRUE ORDER BY amount ASC
	`)
	if err != nil {
		c.JSON(500, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	type Plan struct {
		ID          string `json:"id"`
		Name        string `json:"name"`
		Code        string `json:"code"`
		Amount      int    `json:"amount"`
		Interval    string `json:"interval"`
		Description string `json:"description"`
	}
	var plans []Plan
	for rows.Next() {
		var p Plan
		rows.Scan(&p.ID, &p.Name, &p.Code, &p.Amount, &p.Interval, &p.Description)
		plans = append(plans, p)
	}
	c.JSON(200, gin.H{"plans": plans})
}

// GET /billing/subscription
func GetSubscription(c *gin.Context) {
	userID := c.GetString("user_id")

	var id, planName, status string
	var periodEnd *time.Time

	err := database.DB.QueryRow(`
		SELECT id, plan_name, status, current_period_end
		FROM subscriptions WHERE user_id = $1
		ORDER BY created_at DESC LIMIT 1
	`, userID).Scan(&id, &planName, &status, &periodEnd)

	if err != nil {
		c.JSON(200, gin.H{"plan_name": "free", "status": "active", "limits": getPlanLimits("free")})
		return
	}

	c.JSON(200, gin.H{
		"id":                 id,
		"plan_name":          planName,
		"status":             status,
		"current_period_end": periodEnd,
		"limits":             getPlanLimits(planName),
	})
}

// POST /billing/initialize
func InitializePayment(c *gin.Context) {
	userID := c.GetString("user_id")

	var req struct {
		PlanCode string `json:"plan_code" binding:"required"`
		Email    string `json:"email"     binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(400, gin.H{"error": err.Error()})
		return
	}

	var planID, planName string
	var amount int
	err := database.DB.QueryRow(`
		SELECT id, name, amount FROM plans WHERE code = $1 AND is_active = TRUE
	`, req.PlanCode).Scan(&planID, &planName, &amount)
	if err != nil {
		c.JSON(404, gin.H{"error": "Plan not found"})
		return
	}

	appURL := os.Getenv("APP_URL")
	if appURL == "" {
		appURL = "http://localhost:3000"
	}

	payload := map[string]interface{}{
		"email":    req.Email,
		"amount":   amount,
		"currency": "KES",
		"plan":     req.PlanCode,
		"metadata": map[string]interface{}{
			"user_id":   userID,
			"plan_id":   planID,
			"plan_name": planName,
		},
		"callback_url": appURL + "/dashboard?payment=success",
	}

	result, err := paystackRequest("POST", "/transaction/initialize", payload)
	if err != nil {
		c.JSON(500, gin.H{"error": "Failed to initialize payment"})
		return
	}

	if result["status"] != true {
		c.JSON(500, gin.H{"error": "Paystack error", "details": result["message"]})
		return
	}

	data := result["data"].(map[string]interface{})
	c.JSON(200, gin.H{
		"authorization_url": data["authorization_url"],
		"access_code":       data["access_code"],
		"reference":         data["reference"],
	})
}

// POST /billing/webhook
func PaystackWebhook(c *gin.Context) {
	body, _ := io.ReadAll(c.Request.Body)
	secret := os.Getenv("PAYSTACK_SECRET_KEY")
	mac := hmac.New(sha512.New, []byte(secret))
	mac.Write(body)
	expected := hex.EncodeToString(mac.Sum(nil))
	signature := c.GetHeader("x-paystack-signature")

	if signature != expected {
		c.JSON(400, gin.H{"error": "Invalid signature"})
		return
	}

	var event map[string]interface{}
	json.Unmarshal(body, &event)

	eventType, _ := event["event"].(string)
	data, _ := event["data"].(map[string]interface{})

	switch eventType {
	case "charge.success":
		billingHandleChargeSuccess(data)
	case "subscription.disable", "invoice.payment_failed":
		billingHandleDowngrade(data)
	}

	c.JSON(200, gin.H{"status": "ok"})
}

func billingHandleChargeSuccess(data map[string]interface{}) {
	metadata, ok := data["metadata"].(map[string]interface{})
	if !ok {
		return
	}
	userID, _   := metadata["user_id"].(string)
	planName, _ := metadata["plan_name"].(string)
	planName     = strings.ToLower(strings.TrimSpace(planName))
	planID, _   := metadata["plan_id"].(string)
	ref, _      := data["reference"].(string)
	amount      := int(data["amount"].(float64))

	if userID == "" || planName == "" {
		return
	}

	subID      := uuid.New().String()
	periodEnd  := time.Now().AddDate(0, 1, 0)

	database.DB.Exec(`
		INSERT INTO subscriptions
			(id, user_id, plan_id, plan_name, status, amount, current_period_start, current_period_end)
		VALUES ($1, $2, $3, $4, 'active', 0, NOW(), $5)
		ON CONFLICT (user_id) DO UPDATE SET
			plan_id              = EXCLUDED.plan_id,
			plan_name            = EXCLUDED.plan_name,
			status               = 'active',
			current_period_start = NOW(),
			current_period_end   = EXCLUDED.current_period_end,
			updated_at           = NOW()
	`, subID, userID, planID, planName, periodEnd)

	database.DB.Exec(`
		INSERT INTO billing_payments (user_id, paystack_ref, amount, currency, status, paid_at)
		VALUES ($1, $2, $3, 'KES', 'success', NOW())
		ON CONFLICT (paystack_ref) DO NOTHING
	`, userID, ref, amount)

	if _, err := database.DB.Exec(`UPDATE users SET plan = $1 WHERE id = $2`, planName, userID); err != nil {
		fmt.Printf("⚠️  webhook plan update error: %v\n", err)
	}

	fmt.Printf("✅ Payment success: user=%s plan=%s ref=%s\n", userID, planName, ref)
}

func billingHandleDowngrade(data map[string]interface{}) {
	customerData, _ := data["customer"].(map[string]interface{})
	email, _        := customerData["email"].(string)
	if email == "" {
		return
	}

	database.DB.Exec(`
		UPDATE subscriptions SET plan_name = 'free', status = 'active', updated_at = NOW()
		WHERE user_id = (SELECT id FROM users WHERE email = $1)
	`, email)
	database.DB.Exec(`UPDATE users SET plan = 'free' WHERE email = $1`, email)

	fmt.Printf("⬇️  Downgraded to free: %s\n", email)
}

// GET /billing/verify?reference=REF
// Called from the frontend after Paystack redirects back.
// Verifies the payment with Paystack and immediately updates the user's plan —
// needed because webhooks don't reach localhost in test/dev mode.
func VerifyPayment(c *gin.Context) {
	ref := c.Query("reference")
	if ref == "" {
		ref = c.Query("trxref") // Paystack sends both; accept either
	}
	if ref == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "reference is required"})
		return
	}

	result, err := paystackRequest("GET", "/transaction/verify/"+ref, nil)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to contact Paystack"})
		return
	}
	if result["status"] != true {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Paystack verification failed"})
		return
	}

	data, ok := result["data"].(map[string]interface{})
	if !ok || data["status"] != "success" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Payment was not successful"})
		return
	}

	metadata, _ := data["metadata"].(map[string]interface{})
	planName, _ := metadata["plan_name"].(string)
	planName     = strings.ToLower(strings.TrimSpace(planName))
	planID, _   := metadata["plan_id"].(string)
	if planName == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Plan not found in payment metadata"})
		return
	}

	amount := 0
	if amt, ok := data["amount"].(float64); ok {
		amount = int(amt)
	}

	// Use the authenticated user's ID — do not trust metadata user_id
	userID := c.GetString("user_id")

	periodEnd := time.Now().AddDate(0, 1, 0)
	subID     := uuid.New().String()

	if _, err := database.DB.Exec(`
		INSERT INTO subscriptions
			(id, user_id, plan_id, plan_name, status, amount, current_period_start, current_period_end)
		VALUES ($1, $2, $3, $4, 'active', $5, NOW(), $6)
		ON CONFLICT (user_id) DO UPDATE SET
			plan_id              = EXCLUDED.plan_id,
			plan_name            = EXCLUDED.plan_name,
			status               = 'active',
			current_period_start = NOW(),
			current_period_end   = EXCLUDED.current_period_end,
			updated_at           = NOW()`,
		subID, userID, planID, planName, amount, periodEnd,
	); err != nil {
		fmt.Printf("⚠️  subscriptions upsert error: %v\n", err)
	}

	if _, err := database.DB.Exec(`UPDATE users SET plan = $1 WHERE id = $2`, planName, userID); err != nil {
		fmt.Printf("⚠️  users plan update error: %v\n", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to update plan: " + err.Error()})
		return
	}

	database.DB.Exec(`
		INSERT INTO billing_payments (user_id, paystack_ref, amount, currency, status, paid_at)
		VALUES ($1, $2, $3, 'KES', 'success', NOW())
		ON CONFLICT (paystack_ref) DO NOTHING`,
		userID, ref, amount,
	)

	fmt.Printf("✅ Verified payment: user=%s plan=%s ref=%s\n", userID, planName, ref)

	c.JSON(http.StatusOK, gin.H{"plan": planName, "message": "Plan upgraded successfully"})
}

// POST /billing/cancel
func CancelSubscription(c *gin.Context) {
	userID := c.GetString("user_id")

	var subCode string
	err := database.DB.QueryRow(`
		SELECT paystack_sub_code FROM subscriptions
		WHERE user_id = $1 AND status = 'active'
	`, userID).Scan(&subCode)

	if err == nil && subCode != "" {
		paystackRequest("POST", "/subscription/disable", map[string]interface{}{
			"code":  subCode,
			"token": subCode,
		})
	}

	database.DB.Exec(`
		UPDATE subscriptions SET plan_name = 'free', status = 'active',
		cancel_at_period_end = TRUE, updated_at = NOW()
		WHERE user_id = $1
	`, userID)
	database.DB.Exec(`UPDATE users SET plan = 'free' WHERE id = $1`, userID)

	c.JSON(200, gin.H{"message": "Subscription cancelled — downgraded to free"})
}