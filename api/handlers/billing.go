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
	MaxMatters  int  `json:"max_matters"`
	MaxClients  int  `json:"max_clients"`
	MaxQueries  int  `json:"max_queries"`
	HasCalendar bool `json:"has_calendar"`
	HasPortal   bool `json:"has_portal"`
	HasWorkflow bool `json:"has_workflow"`
}

func getPlanLimits(planName string) PlanLimits {
	switch planName {
	case "starter":
		return PlanLimits{MaxMatters: 10, MaxClients: 10, MaxQueries: -1, HasCalendar: false, HasPortal: false, HasWorkflow: false}
	case "pro":
		return PlanLimits{MaxMatters: -1, MaxClients: -1, MaxQueries: -1, HasCalendar: true, HasPortal: true, HasWorkflow: true}
	default:
		return PlanLimits{MaxMatters: 1, MaxClients: 1, MaxQueries: 5, HasCalendar: false, HasPortal: false, HasWorkflow: false}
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
		INSERT INTO payments (user_id, paystack_ref, amount, currency, status, paid_at)
		VALUES ($1, $2, $3, 'KES', 'success', NOW())
		ON CONFLICT (paystack_ref) DO NOTHING
	`, userID, ref, amount)

	database.DB.Exec(`UPDATE users SET plan = $1 WHERE id = $2`, planName, userID)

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