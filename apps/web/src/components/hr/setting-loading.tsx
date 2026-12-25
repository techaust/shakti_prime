import { FormSkeletonPage, ListSkeletonPage } from './skeletons';

// HR's settings while they are on their way, as wide as the pages themselves.

export function SettingListLoading() {
  return (
    <div className="max-w-detail mx-auto w-full">
      <ListSkeletonPage />
    </div>
  );
}

export function SettingFormLoading() {
  return (
    <div className="max-w-form mx-auto w-full">
      <FormSkeletonPage fields={6} />
    </div>
  );
}
