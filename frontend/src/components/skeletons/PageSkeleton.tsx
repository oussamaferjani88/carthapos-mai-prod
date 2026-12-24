import { Skeleton } from "@/components/ui/skeleton";

/** What shows for the moment a page's code takes to load: the same for every page. */
const PageSkeleton = () => (
  <div className="min-h-screen bg-background" aria-busy="true">
    <div className="h-16 border-b bg-card" />
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <Skeleton className="h-9 w-64 max-w-full" />
      <Skeleton className="h-5 w-96 max-w-full" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  </div>
);

export default PageSkeleton;
