export type AdminAuditAction =
  | 'approve'
  | 'reject'
  | 'suspend'
  | 'delete'
  | 'verification_revoke';

export interface AdminAuditLog {
  admin_id: string;
  action_type: AdminAuditAction;
  target_type: 'opportunity' | 'organization' | 'user';
  target_id: string;
  reason: string;
  created_at: Date;
}
