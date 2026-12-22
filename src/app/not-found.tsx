import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { buttonClass } from "@/lib/button-style";

/** Any address that has no page, in the language of the build (without this file Next shows its own page in English). `/` leads to the home of the role, or to the sign-in. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-6 pl-[max(1.5rem,env(safe-area-inset-left))] pr-[max(1.5rem,env(safe-area-inset-right))]">
      <EmptyState
        className="w-full max-w-sm"
        icon={FileQuestion}
        testId="not-found"
        title="Страница не найдена"
        hint="Проверьте адрес или вернитесь на главную страницу."
        action={<Link href="/" className={buttonClass({ variant: "primary" })} data-variant="primary" data-size="md">На главную</Link>}
      />
    </main>
  );
}
