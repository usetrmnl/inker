import { useState, type FormEvent } from 'react';
import { Card, Input, Button } from '../common';
import { authService } from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';

const PASSWORD_MIN_LENGTH = 8;

/**
 * Change the password of the Inker account. Signs out every other session.
 */
export function AccountSettings() {
  const { showNotification } = useNotification();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < PASSWORD_MIN_LENGTH) {
      setError(`The new password needs at least ${PASSWORD_MIN_LENGTH} characters`);
      return;
    }
    if (newPassword !== confirm) {
      setError('The two new passwords are not the same');
      return;
    }
    setIsSaving(true);
    try {
      await authService.changePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirm('');
      showNotification('success', 'Password changed. Other sessions were signed out.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not change the password');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card>
      <form onSubmit={handleSubmit} className="p-6 space-y-4">
        <div>
          <h3 className="text-sm font-medium text-text-primary">Change password</h3>
          <p className="text-sm text-text-secondary mt-1">
            Every other browser that is signed in will be signed out.
          </p>
        </div>
        <Input
          id="current-password"
          label="Current password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          required
          autoComplete="current-password"
        />
        <Input
          id="new-password"
          label="New password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          required
          autoComplete="new-password"
          placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
        />
        <Input
          id="new-password-confirm"
          label="Repeat new password"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          required
          autoComplete="new-password"
          error={error ?? undefined}
        />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" disabled={isSaving}>
            {isSaving ? 'Saving...' : 'Change password'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
