
export default function CashboxLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="h-screen w-screen bg-background text-foreground galaxy-theme">
      {children}
    </div>
  );
}
