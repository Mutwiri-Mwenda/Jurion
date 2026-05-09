package handlers

import (
	"fmt"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"github.com/lsk/api/database"
	"time"

	"github.com/lsk/api/helpers"
)

var documentTemplates = map[string]struct {
	Name   string
	Fields []string
	Prompt string
}{
	"demand_letter": {
		Name:   "Demand Letter",
		Fields: []string{"client_name", "opponent_name", "matter_description", "amount_owed", "deadline_days", "advocate_name", "firm_name"},
		Prompt: `Draft a formal demand letter under Kenyan law. The letter should:
- Be on law firm letterhead format
- Reference relevant Kenyan statutes where applicable
- State the claim clearly and precisely
- Give a specific deadline for compliance
- State consequences of non-compliance (legal action)
- Use formal legal language appropriate for Kenyan courts
- Include a proper salutation and sign-off`,
	},
	"plaint": {
		Name:   "Plaint / Petition",
		Fields: []string{"plaintiff_name", "defendant_name", "court_name", "cause_of_action", "facts", "relief_sought", "advocate_name"},
		Prompt: `Draft a formal Plaint under the Civil Procedure Act (Cap 21) of Kenya. Include:
- Proper court heading and case details
- Parties section (Plaintiff and Defendant)
- Jurisdiction clause
- Numbered paragraphs for background facts
- Cause of action clearly stated
- Particulars of the claim
- Relief/remedies sought
- Advocate's signature block
Follow the format used in Kenyan High Court pleadings.`,
	},
	"affidavit": {
		Name:   "Affidavit",
		Fields: []string{"deponent_name", "deponent_id", "deponent_address", "matter_description", "facts", "court_name", "advocate_name"},
		Prompt: `Draft a formal Affidavit under Kenyan law (Oaths and Statutory Declarations Act Cap 15). Include:
- Proper court heading
- Deponent's full details and ID
- Numbered paragraphs
- Each paragraph as a sworn statement
- Jurat (sworn before commissioner for oaths)
- Proper format for Kenyan courts`,
	},
	"notice_to_quit": {
		Name:   "Notice to Quit",
		Fields: []string{"landlord_name", "tenant_name", "property_address", "tenancy_type", "notice_period", "reason", "advocate_name"},
		Prompt: `Draft a Notice to Quit under the Landlord and Tenant (Shops, Hotels and Catering Establishments) Act or Rent Restriction Act of Kenya as applicable. Include:
- Proper identification of parties
- Property description
- Legal basis for notice
- Notice period as required by Kenyan law
- Date by which premises must be vacated
- Consequences of non-compliance`,
	},
	"employment_contract": {
		Name:   "Employment Contract",
		Fields: []string{"employer_name", "employee_name", "job_title", "salary", "start_date", "probation_period", "notice_period", "advocate_name"},
		Prompt: `Draft an Employment Contract compliant with the Employment Act 2007 of Kenya. Include:
- Parties and commencement date
- Job title and duties
- Remuneration and benefits (NSSF, NHIF, PAYE compliance)
- Working hours per Employment Act
- Leave entitlements (annual, sick, maternity/paternity)
- Probation period
- Termination provisions per Section 44-47 Employment Act
- Confidentiality clause
- Dispute resolution (Labour Court)
- Governing law: Laws of Kenya`,
	},
	"settlement_agreement": {
		Name:   "Settlement Agreement",
		Fields: []string{"party1_name", "party2_name", "dispute_description", "settlement_amount", "payment_terms", "release_scope", "advocate_name"},
		Prompt: `Draft a Settlement Agreement and Deed of Release under Kenyan law. Include:
- Recitals describing the dispute
- Settlement terms and payment
- Full and final settlement clause
- Mutual release of claims
- Confidentiality clause
- Non-disparagement clause
- Governing law (Laws of Kenya)
- Execution block for both parties and witnesses`,
	},
	"witness_statement": {
		Name:   "Witness Statement",
		Fields: []string{"witness_name", "witness_id", "witness_occupation", "case_reference", "court_name", "facts", "advocate_name"},
		Prompt: `Draft a Witness Statement for use in Kenyan court proceedings. Include:
- Heading with case reference
- Witness identification details
- Statement of truth
- Chronological numbered paragraphs
- Facts stated in first person
- Reference to exhibits where relevant
- Statement that contents are true
- Signature block`,
	},
	"grounds_of_appeal": {
		Name:   "Grounds of Appeal",
		Fields: []string{"appellant_name", "respondent_name", "lower_court", "case_number", "judgment_date", "grounds", "relief_sought", "advocate_name"},
		Prompt: `Draft Grounds of Appeal for a Kenyan appellate court. Include:
- Proper court heading (Court of Appeal or High Court as applicable)
- Case reference
- Particulars of the judgment being appealed
- Numbered grounds of appeal (errors of law and/or fact)
- Each ground clearly stated and specific
- Relief sought from appellate court
- Advocate's signature and address for service
Follow Court of Appeal Rules 2022 format.`,
	},
}

// ExplainClause explains a legal clause in plain English
func ExplainClause(c *gin.Context) {
	var req struct {
		Clause   string `json:"clause"    binding:"required,min=10"`
		Context  string `json:"context"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 1500
	}

	systemPrompt := `You are a Kenyan legal expert helping advocates understand contract clauses.
Explain the following clause in plain English. Cover:
1. What it means in simple terms
2. The key obligations it creates for each party
3. Any risks or red flags to watch for
4. Whether it is standard practice in Kenya or unusual
Keep your explanation concise and practical — the reader is a Kenyan advocate, not a layperson.`

	userMsg := "Clause to explain:\n\n" + req.Clause
	if req.Context != "" {
		userMsg += "\n\nDocument context: " + req.Context
	}

	explanation, _, err := helpers.GetChatCompletion(systemPrompt, []helpers.ChatMessage{}, userMsg, model, maxTokens)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to explain clause"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"explanation": explanation})
}

// SuggestClauses suggests relevant clauses for a given document type and context
func SuggestClauses(c *gin.Context) {
	var req struct {
		DocumentType string `json:"document_type" binding:"required"`
		Context      string `json:"context"`
		Purpose      string `json:"purpose"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 2000
	}

	systemPrompt := `You are a Kenyan contract drafting expert. Suggest specific clauses a lawyer should include in the described document.

For each suggested clause:
1. Give the clause a short title
2. Provide the actual clause text (ready to use, in formal legal language)
3. Briefly explain why it is important in Kenya

Format each clause as:
## [Clause Title]
[Clause text]
*Why include:* [brief reason]*

Reference Kenyan law (Employment Act, Companies Act, Land Act, etc.) where relevant.
Suggest 4-6 clauses.`

	userMsg := fmt.Sprintf("Document type: %s", req.DocumentType)
	if req.Context != "" {
		userMsg += "\nContext: " + req.Context
	}
	if req.Purpose != "" {
		userMsg += "\nPurpose: " + req.Purpose
	}

	suggestions, _, err := helpers.GetChatCompletion(systemPrompt, []helpers.ChatMessage{}, userMsg, model, maxTokens)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate suggestions"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"suggestions": suggestions})
}

func ListDocumentTemplates(c *gin.Context) {
	type Template struct {
		ID     string   `json:"id"`
		Name   string   `json:"name"`
		Fields []string `json:"fields"`
	}
	var templates []Template
	for id, t := range documentTemplates {
		templates = append(templates, Template{ID: id, Name: t.Name, Fields: t.Fields})
	}
	c.JSON(http.StatusOK, gin.H{"templates": templates})
}

func DraftDocument(c *gin.Context) {
	userID := c.MustGet("user_id")
	var req struct {
		TemplateID string            `json:"template_id" binding:"required"`
		MatterID   string            `json:"matter_id"`
		Fields     map[string]string `json:"fields" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	tmpl, ok := documentTemplates[req.TemplateID]
	if !ok {
		c.JSON(http.StatusBadRequest, gin.H{"error": "Unknown template"})
		return
	}

	// Get advocate info
	var advocateName, firmName string
	database.DB.QueryRow(`SELECT full_name, COALESCE(firm_name,'') FROM users WHERE id = $1`, userID).
		Scan(&advocateName, &firmName)

	// Build field context
	var fieldParts []string
	for k, v := range req.Fields {
		if v != "" {
			fieldParts = append(fieldParts, fmt.Sprintf("%s: %s", strings.ReplaceAll(k, "_", " "), v))
		}
	}
	if req.Fields["advocate_name"] == "" {
		fieldParts = append(fieldParts, "advocate name: "+advocateName)
	}
	if req.Fields["firm_name"] == "" && firmName != "" {
		fieldParts = append(fieldParts, "firm name: "+firmName)
	}

	// Today's date
	fieldParts = append(fieldParts, "date: "+time.Now().Format("2 January 2006"))

	userMessage := fmt.Sprintf("Document details:\n%s\n\nPlease draft the complete %s document.",
		strings.Join(fieldParts, "\n"), tmpl.Name)

	model := c.GetString("ai_model")
	if model == "" {
		model = "gpt-4o-mini"
	}
	maxTokens := c.GetInt("ai_max_tokens")
	if maxTokens == 0 {
		maxTokens = 4000
	}

	answer, _, err := helpers.GetChatCompletion(tmpl.Prompt, []helpers.ChatMessage{}, userMessage, model, maxTokens)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "Failed to generate document"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"document":    answer,
		"template_id": req.TemplateID,
		"title":       tmpl.Name,
	})
}
