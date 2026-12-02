import { cn } from '@/lib/utils';

export function Logo({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center p-2 bg-primary/10 border border-primary/20 text-primary rounded-xl shadow-sm aspect-square shrink-0',
        className
      )}
      {...props}
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="h-5 w-5"
      >
        <path
          d="M18 11.5C15.1 9.5 11.2 8.75 7.25 9.25C6.15 9.39 5.25 10.33 5.25 11.45V25.2C5.25 26.44 6.32 27.39 7.55 27.22C11.15 26.72 14.95 27.42 18 29.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18 11.5C20.9 9.5 24.8 8.75 28.75 9.25C29.85 9.39 30.75 10.33 30.75 11.45V25.2C30.75 26.44 29.68 27.39 28.45 27.22C24.85 26.72 21.05 27.42 18 29.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M18 11.5V29.5"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M13.5 6.5C14.9 4.5 17.5 3.75 19.75 4.35C21.6 4.85 22.85 6.3 23.15 8"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle cx="10.25" cy="7.25" r="1.4" fill="currentColor" />
      </svg>
    </div>
  );
}
