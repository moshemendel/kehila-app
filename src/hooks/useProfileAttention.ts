import { useManagerAlertsFeed } from '../context/ManagerAlertsContext';

/**
 * Whether something behind the profile button waits for the user: it puts the
 * "!" on the home screen's avatar. Today that is a manager's pending work; a new
 * policy to accept or a message joins the condition here.
 */
export function useProfileAttention(): boolean {
  return useManagerAlertsFeed().total > 0;
}
