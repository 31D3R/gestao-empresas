/** Círculo girando + "carregando": item esperando resposta do órgão ou do bureau. */
export function Carregando({ texto = "carregando" }: { texto?: string }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs text-teal-800">
      <span aria-hidden className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-teal-200 border-t-teal-700" />
      {texto}
    </span>
  );
}
