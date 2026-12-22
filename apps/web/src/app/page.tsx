export default function PaginaInicio(): React.ReactElement {
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
      }}
    >
      <img src="/icons/icon-512.png" alt="MyRest" width={120} height={120} />
      <h1 style={{ fontSize: 48, margin: 0 }}>MyRest</h1>
      <p style={{ color: 'var(--color-texto-tenue)' }}>POS + CRM para restaurantes</p>
    </main>
  );
}
