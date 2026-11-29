package repository

import (
	"context"
	"database/sql"
	"errors"

	"github.com/google/uuid"

	"github.com/x-reconstruction/api/internal/domain"
)

func (r *PostgresRepository) CreateManualPaymentProof(ctx context.Context, proof *domain.ManualPaymentProof) error {
	if proof.ID == uuid.Nil {
		proof.ID = uuid.New()
	}
	if proof.Status == "" {
		proof.Status = "pending"
	}
	if proof.BillingCycle == "" {
		proof.BillingCycle = "monthly"
	}

	query := `
		INSERT INTO manual_payment_proofs (
			id, user_id, plan_id, billing_cycle, amount_cents, coin, wallet_address,
			contact_type, contact_value, proof_image_url, tx_hash, status
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
		RETURNING created_at, updated_at
	`
	return r.db.QueryRowContext(ctx, query,
		proof.ID, proof.UserID, proof.PlanID, proof.BillingCycle, proof.AmountCents,
		proof.Coin, proof.WalletAddress, proof.ContactType, proof.ContactValue,
		proof.ProofImageURL, proof.TxHash, proof.Status,
	).Scan(&proof.CreatedAt, &proof.UpdatedAt)
}

func (r *PostgresRepository) CountMonthlyManualPaymentProofs(ctx context.Context, userID uuid.UUID) (int, error) {
	var count int
	err := r.db.QueryRowContext(ctx, `
		SELECT COUNT(*)
		FROM manual_payment_proofs
		WHERE user_id = $1
		  AND created_at >= NOW() - INTERVAL '30 days'
	`, userID).Scan(&count)
	return count, err
}

func (r *PostgresRepository) GetUserManualPaymentProofs(ctx context.Context, userID uuid.UUID, limit int) ([]domain.ManualPaymentProof, error) {
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	rows, err := r.db.QueryContext(ctx, `
		SELECT mp.id, mp.user_id, mp.plan_id, COALESCE(p.name, mp.plan_id),
		       mp.billing_cycle, mp.amount_cents, mp.coin, mp.wallet_address,
		       mp.contact_type, mp.contact_value, mp.proof_image_url,
		       COALESCE(mp.tx_hash, ''), mp.status, mp.reviewed_by,
		       COALESCE(mp.review_note, ''), mp.reviewed_at, mp.created_at, mp.updated_at
		FROM manual_payment_proofs mp
		LEFT JOIN membership_plans p ON p.id = mp.plan_id
		WHERE mp.user_id = $1
		ORDER BY mp.created_at DESC
		LIMIT $2
	`, userID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []domain.ManualPaymentProof
	for rows.Next() {
		var m domain.ManualPaymentProof
		if err := rows.Scan(
			&m.ID, &m.UserID, &m.PlanID, &m.PlanName,
			&m.BillingCycle, &m.AmountCents, &m.Coin, &m.WalletAddress,
			&m.ContactType, &m.ContactValue, &m.ProofImageURL,
			&m.TxHash, &m.Status, &m.ReviewedBy,
			&m.ReviewNote, &m.ReviewedAt, &m.CreatedAt, &m.UpdatedAt,
		); err != nil {
			continue
		}
		list = append(list, m)
	}
	return list, nil
}

func (r *PostgresRepository) GetManualPaymentProofByID(ctx context.Context, id uuid.UUID) (*domain.ManualPaymentProof, error) {
	var m domain.ManualPaymentProof
	var u domain.User
	err := r.db.QueryRowContext(ctx, `
		SELECT mp.id, mp.user_id, mp.plan_id, COALESCE(p.name, mp.plan_id),
		       mp.billing_cycle, mp.amount_cents, mp.coin, mp.wallet_address,
		       mp.contact_type, mp.contact_value, mp.proof_image_url,
		       COALESCE(mp.tx_hash, ''), mp.status, mp.reviewed_by,
		       COALESCE(mp.review_note, ''), mp.reviewed_at, mp.created_at, mp.updated_at,
		       u.username, COALESCE(pr.display_name, u.username), COALESCE(u.email, ''), COALESCE(pr.avatar_url, ''), COALESCE(u.role, 'member')
		FROM manual_payment_proofs mp
		JOIN users u ON u.id = mp.user_id
		LEFT JOIN user_profiles pr ON pr.user_id = u.id
		LEFT JOIN membership_plans p ON p.id = mp.plan_id
		WHERE mp.id = $1
	`, id).Scan(
		&m.ID, &m.UserID, &m.PlanID, &m.PlanName,
		&m.BillingCycle, &m.AmountCents, &m.Coin, &m.WalletAddress,
		&m.ContactType, &m.ContactValue, &m.ProofImageURL,
		&m.TxHash, &m.Status, &m.ReviewedBy,
		&m.ReviewNote, &m.ReviewedAt, &m.CreatedAt, &m.UpdatedAt,
		&u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.Role,
	)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("manual payment proof not found")
		}
		return nil, err
	}
	u.ID = m.UserID
	m.User = &u
	return &m, nil
}

func (r *PostgresRepository) GetAdminManualPaymentProofs(ctx context.Context, status string, limit, offset int) ([]domain.ManualPaymentProof, error) {
	if limit <= 0 || limit > 100 {
		limit = 50
	}
	if offset < 0 {
		offset = 0
	}

	query := `
		SELECT mp.id, mp.user_id, mp.plan_id, COALESCE(p.name, mp.plan_id),
		       mp.billing_cycle, mp.amount_cents, mp.coin, mp.wallet_address,
		       mp.contact_type, mp.contact_value, mp.proof_image_url,
		       COALESCE(mp.tx_hash, ''), mp.status, mp.reviewed_by,
		       COALESCE(mp.review_note, ''), mp.reviewed_at, mp.created_at, mp.updated_at,
		       u.username, COALESCE(pr.display_name, u.username), COALESCE(u.email, ''), COALESCE(pr.avatar_url, ''), COALESCE(u.role, 'member')
		FROM manual_payment_proofs mp
		JOIN users u ON u.id = mp.user_id
		LEFT JOIN user_profiles pr ON pr.user_id = u.id
		LEFT JOIN membership_plans p ON p.id = mp.plan_id
	`
	var rows *sql.Rows
	var err error
	if status != "" && status != "all" {
		query += ` WHERE mp.status = $1 ORDER BY mp.created_at DESC LIMIT $2 OFFSET $3`
		rows, err = r.db.QueryContext(ctx, query, status, limit, offset)
	} else {
		query += ` ORDER BY mp.created_at DESC LIMIT $1 OFFSET $2`
		rows, err = r.db.QueryContext(ctx, query, limit, offset)
	}
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var list []domain.ManualPaymentProof
	for rows.Next() {
		var m domain.ManualPaymentProof
		var u domain.User
		if err := rows.Scan(
			&m.ID, &m.UserID, &m.PlanID, &m.PlanName,
			&m.BillingCycle, &m.AmountCents, &m.Coin, &m.WalletAddress,
			&m.ContactType, &m.ContactValue, &m.ProofImageURL,
			&m.TxHash, &m.Status, &m.ReviewedBy,
			&m.ReviewNote, &m.ReviewedAt, &m.CreatedAt, &m.UpdatedAt,
			&u.Username, &u.DisplayName, &u.Email, &u.AvatarURL, &u.Role,
		); err != nil {
			continue
		}
		u.ID = m.UserID
		m.User = &u
		list = append(list, m)
	}
	return list, nil
}

func (r *PostgresRepository) ReviewManualPaymentProof(ctx context.Context, id, reviewerID uuid.UUID, status, note string) error {
	res, err := r.db.ExecContext(ctx, `
		UPDATE manual_payment_proofs
		SET status = $1,
		    reviewed_by = $2,
		    review_note = $3,
		    reviewed_at = NOW(),
		    updated_at = NOW()
		WHERE id = $4 AND status = 'pending'
	`, status, reviewerID, note, id)
	if err != nil {
		return err
	}
	rows, _ := res.RowsAffected()
	if rows == 0 {
		return errors.New("manual payment proof not found or already reviewed")
	}
	return nil
}
