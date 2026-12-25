import { redirect } from 'next/navigation';
import { MY_CLAIMS_HREF } from '../../../screens/my-work';

/** My expenses moved to My work, Claims (docs/runs/phase7/vs-people.md point 15). */
export default function OldExpensesPage(): never {
  redirect(MY_CLAIMS_HREF);
}
