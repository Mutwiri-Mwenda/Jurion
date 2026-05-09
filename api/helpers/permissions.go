package helpers

func CanViewFinancials(role string) bool {
	return role == "owner" || role == "senior_associate"
}

func CanViewAllInvoices(role string) bool {
	return role == "owner" || role == "senior_associate"
}

func CanViewAllMatters(role string) bool {
	return role == "owner" || role == "senior_associate"
}

func CanManageTeam(role string) bool {
	return role == "owner"
}

func CanManageBilling(role string) bool {
	return role == "owner"
}

func CanSetupClientPortal(role string) bool {
	return role == "owner" || role == "senior_associate"
}
