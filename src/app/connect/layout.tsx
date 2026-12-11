// Panel de administración de Connect: estilo negro, separado del de las academias.
export default function ConnectLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="dark-bg" aria-hidden="true" />
      <div className="dark">{children}</div>
    </>
  );
}
