package handlers

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
)

func ListMatterParties(c *gin.Context) {
	matterID := c.Param("id")
	userID   := c.MustGet("user_id")

	// Verify matter belongs to user
	var count int
	database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE id=$1 AND user_id=$2`, matterID, userID).Scan(&count)
	if count == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Matter not found"})
		return
	}

	rows, _ := database.DB.Query(`
		SELECT id::text, full_name, role, COALESCE(id_number,''),
		       COALESCE(email,''), COALESCE(phone,''), COALESCE(notes,''),
		       COALESCE(client_id::text,''), created_at
		FROM matter_parties WHERE matter_id=$1
		ORDER BY created_at ASC`, matterID)
	defer rows.Close()

	type Party struct {
		ID        string    `json:"id"`
		FullName  string    `json:"full_name"`
		Role      string    `json:"role"`
		IDNumber  string    `json:"id_number"`
		Email     string    `json:"email"`
		Phone     string    `json:"phone"`
		Notes     string    `json:"notes"`
		ClientID  string    `json:"client_id"`
		CreatedAt time.Time `json:"created_at"`
	}
	var parties []Party
	for rows.Next() {
		var p Party
		rows.Scan(&p.ID, &p.FullName, &p.Role, &p.IDNumber, &p.Email, &p.Phone, &p.Notes, &p.ClientID, &p.CreatedAt)
		parties = append(parties, p)
	}
	if parties == nil { parties = []Party{} }
	c.JSON(http.StatusOK, gin.H{"parties": parties})
}

func AddMatterParty(c *gin.Context) {
	matterID := c.Param("id")
	userID   := c.MustGet("user_id")

	var count int
	database.DB.QueryRow(`SELECT COUNT(*) FROM matters WHERE id=$1 AND user_id=$2`, matterID, userID).Scan(&count)
	if count == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Matter not found"})
		return
	}

	var req struct {
		FullName string `json:"full_name" binding:"required"`
		Role     string `json:"role" binding:"required"`
		IDNumber string `json:"id_number"`
		Email    string `json:"email"`
		Phone    string `json:"phone"`
		Notes    string `json:"notes"`
		ClientID string `json:"client_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := database.DB.QueryRow(`
		INSERT INTO matter_parties (matter_id, full_name, role, id_number, email, phone, notes, client_id)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text`,
		matterID, req.FullName, req.Role,
		nullStr(req.IDNumber), nullStr(req.Email), nullStr(req.Phone),
		nullStr(req.Notes), nullStr(req.ClientID),
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to add party"})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id, "message": "Party added"})
}

func DeleteMatterParty(c *gin.Context) {
	partyID := c.Param("party_id")
	userID  := c.MustGet("user_id")

	// Verify via matter ownership
	var count int
	database.DB.QueryRow(`
		SELECT COUNT(*) FROM matter_parties mp
		JOIN matters m ON m.id = mp.matter_id
		WHERE mp.id=$1 AND m.user_id=$2`, partyID, userID,
	).Scan(&count)
	if count == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "Party not found"})
		return
	}

	database.DB.Exec(`DELETE FROM matter_parties WHERE id=$1`, partyID)
	c.JSON(http.StatusOK, gin.H{"message": "Party removed"})
}
