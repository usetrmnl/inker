import { useState, type FormEvent } from 'react';
import { Card, Input, Button } from '../common';
import { authService } from '../../services/api';
import { useNotification } from '../../contexts/NotificationContext';
import { copyText } from '../../utils/clipboard';

const PASSWORD_MIN_LENGTH = 8;
const RESET_COMMAND = 'docker exec -it inker inker-reset-password';

/**
 * Change the password of the Inker account (signs out every other session),
 * and how to reset it when it is forgotten.
 */
export function AccountSettings() {
  const { showNotification } = useNotification();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await copyText(RESET_COMMAND);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      showNotification('error', 'Could not copy. Select the command and copy it yourself.');
    }
  };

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
    <div className="space-y-6">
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

      <Card>
        <div className="p-6 space-y-4">
          <div>
            <h3 className="text-sm font-medium text-text-primary">Forgot the password?</h3>
            <p className="text-sm text-text-secondary mt-1">
              Inker has no email to send a reset link to. Whoever can run commands on the server where Inker
              runs can reset the account with:
            </p>
          </div>
          <div className="flex items-center gap-3">
            <code className="flex-1 px-3 py-2 bg-bg-muted rounded-lg font-mono text-sm text-text-primary select-all overflow-x-auto whitespace-nowrap">
              {RESET_COMMAND}
            </code>
            <Button type="button" variant="secondary" onClick={handleCopy}>
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <ul className="list-disc ml-5 space-y-1 text-sm text-text-secondary">
            <li>
              It deletes only the account: the username and password. Devices, screens, plugins and their
              stored secrets stay.
            </li>
            <li>
              Inker then asks to create the account again, with a new setup code from its log:{' '}
              <code className="font-mono text-text-primary">docker logs inker</code>
            </li>
            <li>
              If your container has another name than <code className="font-mono">inker</code>, use that name.
            </li>
          </ul>
        </div>
      </Card>
    </div>
  );
}
