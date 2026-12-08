import { useState } from "react";
import { adminApi, packageApi } from "../../api";
import { useApp } from "../../ctx";
import { useLoad } from "../../hooks";
import { inr } from "../../util";
import type { ReadingPackage, SavePackageInput } from "../../types";
import { Confirm } from "../Modal";
import { TableWrap } from "./Shared";

const emptyForm = (): SavePackageInput => ({ name: "", description: "", cardCount: 1, price: 100 });

/** Admin-only editor for the public reading package catalogue. */
export default function PackagesPanel() {
  const { version, toast } = useApp();
  const { data, loading, error, reload } = useLoad(() => packageApi.list(), [version]);
  const [form, setForm] = useState<SavePackageInput>(emptyForm);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<ReadingPackage | null>(null);

  const reset = () => { setForm(emptyForm()); setEditingId(null); };
  const edit = (item: ReadingPackage) => {
    setEditingId(item.id);
    setForm({ name: item.name, description: item.description ?? "", cardCount: item.cardCount, price: item.price });
  };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    const input = { ...form, name: form.name.trim(), description: form.description?.trim() || null };
    try {
      if (editingId === null) {
        await adminApi.createPackage(input);
        toast("Package created.");
      } else {
        await adminApi.updatePackage(editingId, input);
        toast("Package updated.");
      }
      reset();
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save package.", "err");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    const item = deleting;
    setDeleting(null);
    try {
      await adminApi.deletePackage(item.id);
      if (editingId === item.id) reset();
      toast("Package deleted.");
      reload();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete package.", "err");
    }
  };

  return (
    <>
      <p className="sub" style={{ marginTop: 0 }}>Create and maintain the reading packages shown on the website. Prices are in rupees.</p>

      <form className="panel package-form" onSubmit={save}>
        <h3>{editingId === null ? "Add a package" : "Edit package"}</h3>
        <div className="package-fields">
          <label className="mlabel">Name
            <input required maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="mlabel">Description
            <textarea rows={3} maxLength={500} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <label className="mlabel">Card count
            <input required type="number" min={1} max={78} step={1} value={form.cardCount} onChange={(e) => setForm({ ...form, cardCount: Number(e.target.value) })} />
          </label>
          <label className="mlabel">Price (₹)
            <input required type="number" min={0.01} max={1000000} step={0.01} value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          </label>
        </div>
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn solid sm" disabled={saving}>{saving ? "Saving…" : editingId === null ? "Create package" : "Save changes"}</button>
          {editingId !== null && <button type="button" className="btn line sm" onClick={reset} disabled={saving}>Cancel edit</button>}
        </div>
      </form>

      <h3 className="sec-h">Website packages</h3>
      <TableWrap loading={loading && !data} error={error} empty={data && data.length === 0 ? "No packages yet. Add one above to show it on the website." : undefined}>
        <table>
          <thead><tr><th>Name</th><th>Description</th><th>Cards</th><th>Price</th><th /></tr></thead>
          <tbody>{data?.map((item) => (
            <tr key={item.id}>
              <td data-label="Name"><b>{item.name}</b></td>
              <td data-label="Description" className="msgcell"><span>{item.description || "—"}</span></td>
              <td data-label="Cards">{item.cardCount}</td>
              <td data-label="Price">{inr(item.price)}</td>
              <td className="act"><div className="acts">
                <button type="button" className="btn line sm" onClick={() => edit(item)}>Edit</button>
                <button type="button" className="btn danger sm" onClick={() => setDeleting(item)}>Delete</button>
              </div></td>
            </tr>
          ))}</tbody>
        </table>
      </TableWrap>
      {deleting && <Confirm title={`Delete “${deleting.name}”?`} text="This package will be removed from the website. The API may prevent deletion if existing bookings use it." action="Delete package" onYes={remove} onNo={() => setDeleting(null)} />}
    </>
  );
}
