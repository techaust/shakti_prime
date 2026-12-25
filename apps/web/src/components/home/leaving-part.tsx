import { listLeftSignIns, listNightClosed } from '../../actions/hr';
import { ClosedLastNight, LeftSignIns } from '../leaving/leaving-lists';
import { FailedPart } from './home-part';

/**
 * Who left and can still sign in, for whoever manages people, and whose sign-in the night closed,
 * for them and for HR (docs/03-roadmap-appendix/phase5.md §6.4). Nothing on most days.
 */
export async function LeavingPart({
  companies,
  selfId,
  managesPeople,
  keepsStaffList,
}: {
  companies: Readonly<Record<number, string>>;
  /** The reader. */
  selfId: string;
  /** `admin.users.write` in every company viewed, as People asks. */
  managesPeople: boolean;
  /** `hr.employee.write` in every company viewed, as the staff list asks. */
  keepsStaffList: boolean;
}) {
  if (!managesPeople && !keepsStaffList) return null;
  const [left, closed] = await Promise.all([
    managesPeople ? listLeftSignIns() : undefined,
    listNightClosed(),
  ]);
  if (left?.ok === false) return <FailedPart part="leaving" failure={left} />;
  if (!closed.ok) return <FailedPart part="leaving" failure={closed} />;
  return (
    <>
      {left === undefined ? null : (
        <LeftSignIns left={left.data} companies={companies} selfId={selfId} />
      )}
      <ClosedLastNight
        closed={closed.data}
        companies={companies}
        canPutBack={keepsStaffList}
        canOpen={managesPeople}
      />
    </>
  );
}
