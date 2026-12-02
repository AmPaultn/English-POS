export default function PublicBookingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="w-full h-full p-0 m-0">
      {children}
    </div>
  );
}