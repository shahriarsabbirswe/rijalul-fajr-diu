export interface AdminModuleColumn {
  key: string;
  label: string;
}

export type AdminModuleCell = string | number | boolean | null;
export type AdminModuleRow = Record<string, AdminModuleCell>;

export function AdminDataModule({
  title,
  columns,
  rows,
  emptyLabel,
  yesLabel,
  noLabel,
  valueTranslations,
}: {
  title: string;
  columns: AdminModuleColumn[];
  rows: AdminModuleRow[];
  emptyLabel: string;
  yesLabel: string;
  noLabel: string;
  valueTranslations: Record<string, string>;
}) {
  return (
    <section className="rounded-2xl border border-parchment-border bg-white p-6 space-y-4">
      <h2 className="text-lg font-bold text-forest">{title}</h2>
      {rows.length === 0 ? (
        <p className="rounded-xl bg-parchment p-4 text-sm text-forest/70">{emptyLabel}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-max text-start text-xs">
            <thead className="bg-parchment">
              <tr>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className="p-2.5 font-bold">
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-parchment-border">
              {rows.map((row, index) => (
                <tr key={typeof row.id === 'string' ? row.id : index}>
                  {columns.map((column) => {
                    const value = row[column.key];
                    return (
                      <td key={column.key} className="max-w-sm p-2.5 align-top">
                        {typeof value === 'boolean'
                          ? value
                            ? yesLabel
                            : noLabel
                          : typeof value === 'string'
                            ? valueTranslations[value] ?? value
                            : value ?? '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
