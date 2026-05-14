import ResultatsClient from "./ResultatsClient";

export default async function ResultatsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ResultatsClient id={id} />;
}
