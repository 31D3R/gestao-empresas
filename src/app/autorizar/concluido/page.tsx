export const metadata = { title: "Autorização registrada", robots: { index: false, follow: false } };

export default function Concluido() {
  return (
    <main className="mx-auto max-w-lg space-y-4 px-4 py-10">
      <h1 className="text-xl font-semibold">Autorização registrada</h1>
      <p className="card text-sm">Obrigado! Sua autorização foi registrada com data e hora. Você já pode fechar esta página.</p>
    </main>
  );
}
