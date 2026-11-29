package repository

import (
	"context"
	"errors"
	"sort"
	"time"

	"github.com/google/uuid"

	"github.com/x-reconstruction/api/internal/domain"
)

// In-memory store slice helper for manual payment proofs used in tests.
var memManualProofs = make(map[uuid.UUID]domain.ManualPaymentProof)

func (m *MemoryRepository) CreateManualPaymentProof(ctx context.Context, proof *domain.ManualPaymentProof) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if proof.ID == uuid.Nil {
		proof.ID = uuid.New()
	}
	now := time.Now()
	proof.CreatedAt = now
	proof.UpdatedAt = now
	if proof.Status == "" {
		proof.Status = "pending"
	}
	memManualProofs[proof.ID] = *proof
	return nil
}

func (m *MemoryRepository) CountMonthlyManualPaymentProofs(ctx context.Context, userID uuid.UUID) (int, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	cutoff := time.Now().Add(-30 * 24 * time.Hour)
	count := 0
	for _, p := range memManualProofs {
		if p.UserID == userID && p.CreatedAt.After(cutoff) {
			count++
		}
	}
	return count, nil
}

func (m *MemoryRepository) GetUserManualPaymentProofs(ctx context.Context, userID uuid.UUID, limit int) ([]domain.ManualPaymentProof, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var list []domain.ManualPaymentProof
	for _, p := range memManualProofs {
		if p.UserID == userID {
			list = append(list, p)
		}
	}
	sort.Slice(list, func(i, j int) bool {
		return list[i].CreatedAt.After(list[j].CreatedAt)
	})
	if limit > 0 && len(list) > limit {
		list = list[:limit]
	}
	return list, nil
}

func (m *MemoryRepository) GetManualPaymentProofByID(ctx context.Context, id uuid.UUID) (*domain.ManualPaymentProof, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	p, ok := memManualProofs[id]
	if !ok {
		return nil, errors.New("manual payment proof not found")
	}
	cp := p
	if u, exists := m.users[p.UserID]; exists {
		cp.User = u
	}
	return &cp, nil
}

func (m *MemoryRepository) GetAdminManualPaymentProofs(ctx context.Context, status string, limit, offset int) ([]domain.ManualPaymentProof, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	var list []domain.ManualPaymentProof
	for _, p := range memManualProofs {
		if status == "" || status == "all" || p.Status == status {
			cp := p
			if u, exists := m.users[p.UserID]; exists {
				cp.User = u
			}
			list = append(list, cp)
		}
	}
	sort.Slice(list, func(i, j int) bool {
		return list[i].CreatedAt.After(list[j].CreatedAt)
	})
	if offset >= len(list) {
		return nil, nil
	}
	end := offset + limit
	if limit <= 0 || end > len(list) {
		end = len(list)
	}
	return list[offset:end], nil
}

func (m *MemoryRepository) ReviewManualPaymentProof(ctx context.Context, id, reviewerID uuid.UUID, status, note string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	p, ok := memManualProofs[id]
	if !ok || p.Status != "pending" {
		return errors.New("manual payment proof not found or already reviewed")
	}
	now := time.Now()
	p.Status = status
	p.ReviewedBy = &reviewerID
	p.ReviewNote = note
	p.ReviewedAt = &now
	p.UpdatedAt = now
	memManualProofs[id] = p
	return nil
}
