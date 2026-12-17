import React, { useEffect, useState } from 'react';
import { Calendar } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { CollapsibleSection } from '../components/common/CollapsibleSection';
import { listCloudPrograms, createCloudProgram, updateCloudProgram, deleteCloudProgram } from '../services/cloudProgramService';
import { getActiveMandalContext } from '../services/supabaseLedgerService';
import { usePinVerification } from '../contexts/PinVerificationContext';

interface Program {
  id: string;
  name: string;
  date: string;
  description?: string;
  status: 'PLANNED' | 'ONGOING' | 'COMPLETED';
}

const Programs: React.FC = () => {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProgram, setEditingProgram] = useState<Program | null>(null);
  const [form, setForm] = useState<{
    name: string;
    date: string;
    description: string;
    status: 'PLANNED' | 'ONGOING' | 'COMPLETED';
  }>({ name: '', date: '', description: '', status: 'PLANNED' });
  const [error, setError] = useState<string>('');
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const { requirePin } = usePinVerification();

  const loadPrograms = async () => {
    try { setPrograms(await listCloudPrograms()); }
    catch (error) { setNotice({type:'err',text:error instanceof Error ? error.message : 'कार्यक्रम लोड करता आले नाही.'}); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    loadPrograms();
    getActiveMandalContext().then(ctx=>setIsAdmin(ctx.role==='admin')).catch(()=>setIsAdmin(false));
  }, []);

  const openAddModal = () => {
    setEditingProgram(null);
    setForm({ name: '', date: '', description: '', status: 'PLANNED' });
    setError('');
    setIsModalOpen(true);
  };

  const openEditModal = (program: Program) => {
    setEditingProgram(program);
    setForm({ name: program.name, date: program.date, description: program.description ?? '', status: program.status });
    setError('');
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.date) { setError('कार्यक्रमाचे नाव आणि तारीख आवश्यक आहे.'); return; }
    const pinOk = await requirePin({
      actionLabel: editingProgram ? 'कार्यक्रम माहिती अद्यतनित करा' : 'नवीन कार्यक्रम जोडा',
    });
    if (!pinOk) return;
    try {
      if (editingProgram) await updateCloudProgram(editingProgram.id, form);
      else await createCloudProgram(form);
      await loadPrograms(); setIsModalOpen(false); setError('');
    } catch (error) { setError(error instanceof Error ? error.message : 'कार्यक्रम जतन करता आला नाही.'); }
  };

  const handleDelete = async () => {
    if (!pendingDeleteId) return;
    const pinOk = await requirePin({ actionLabel: 'कार्यक्रम हटवा' });
    if (!pinOk) return;
    try {
      await deleteCloudProgram(pendingDeleteId); setPendingDeleteId(null);
      setNotice({ type: 'ok', text: 'कार्यक्रम यशस्वीरीत्या हटवला.' }); await loadPrograms();
    } catch (error) { setNotice({ type: 'err', text: error instanceof Error ? error.message : 'कार्यक्रम हटवता आला नाही.' }); }
  };

  return (
    <div className="space-y-4">
      <div className="pb-3 border-b">
        <h2 className="text-2xl font-bold text-gray-800">कार्यक्रम व उत्सव</h2>
        <p className="text-sm text-gray-500 mt-1">खालील विभागावर क्लिक करून कार्यक्रम यादी व व्यवस्थापन उघडा.</p>
      </div>

      {notice && (
        <p className={notice.type === 'ok' ? 'text-green-700' : 'text-red-600'} role="status">
          {notice.text}
        </p>
      )}

      <CollapsibleSection
        id="programs-list"
        title={`कार्यक्रम व उत्सव यादी (${programs.length})`}
        subtitle="मंडळाचे नियोजित, चालू व पूर्ण कार्यक्रम पहा व व्यवस्थापित करा."
        icon={<Calendar className="w-5 h-5 text-forest shrink-0" />}
        isOpen={listOpen}
        onToggle={() => setListOpen((prev) => !prev)}
      >
        <div className="space-y-4">
          {isAdmin && (
            <button onClick={openAddModal} className="px-4 py-2 bg-forest text-white rounded hover:bg-amber-800 transition text-sm font-medium">
              नवीन कार्यक्रम जोडा
            </button>
          )}
          {pendingDeleteId && (
            <div className="bg-amber-50 border border-amber-200 rounded p-3 space-y-2">
              <p>नक्कीच हा कार्यक्रम हटवायचा आहे?</p>
              <div className="flex gap-2">
                <button type="button" onClick={handleDelete} className="px-3 py-1 bg-red-600 text-white rounded">
                  होय, हटवा
                </button>
                <button type="button" onClick={() => setPendingDeleteId(null)} className="px-3 py-1 bg-gray-300 rounded">
                  नाही
                </button>
              </div>
            </div>
          )}
          {loading ? (
            <p className="text-sm text-gray-500">कार्यक्रम लोड होत आहेत…</p>
          ) : programs.length === 0 ? (
            <p className="text-gray-500">कोणतेही कार्यक्रम उपलब्ध नाहीत.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="min-w-full bg-white shadow rounded">
                <thead className="bg-forest text-white">
                  <tr>
                    <th className="px-4 py-2 text-left">नाव</th>
                    <th className="px-4 py-2 text-left">तारीख</th>
                    <th className="px-4 py-2 text-left">स्थिती</th>
                    {isAdmin && <th className="px-4 py-2 text-left">क्रिया</th>}
                  </tr>
                </thead>
                <tbody>
                  {programs.map((p) => (
                    <tr key={p.id} className="border-b">
                      <td className="px-4 py-2">{p.name}</td>
                      <td className="px-4 py-2">{new Date(p.date).toLocaleDateString('mr-IN', { timeZone: 'UTC' })}</td>
                      <td className="px-4 py-2">{p.status === 'PLANNED' ? 'योजनाबद्ध' : p.status === 'ONGOING' ? 'सध्या चालू' : 'पूर्ण'}
                      </td>
                      {isAdmin && <td className="px-4 py-2 space-x-2">
                        <button onClick={() => openEditModal(p)} className="px-2 py-1 bg-saffron text-white rounded hover:bg-amber-600 transition">
                          संपादित करा
                        </button>
                        <button onClick={() => { setNotice(null); setPendingDeleteId(p.id); }} className="px-2 py-1 bg-gray-300 text-gray-800 rounded hover:bg-gray-400">
                          हटवा
                        </button>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CollapsibleSection>

      {isAdmin && <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingProgram ? 'कार्यक्रम संपादित करा' : 'नवीन कार्यक्रम'}>
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <p className="text-red-600">{error}</p>}
          <div>
            <label className="block mb-1">नाव</label>
            <input
              type="text"
              required
              className="w-full border rounded px-2 py-1"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div>
            <label className="block mb-1">तारीख</label>
            <input
              type="date"
              required
              className="w-full border rounded px-2 py-1"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
          <div>
            <label className="block mb-1">वर्णन (ऐच्छिक)</label>
            <textarea
              className="w-full border rounded px-2 py-1"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <label className="block mb-1">स्थिती</label>
            <select
              className="w-full border rounded px-2 py-1"
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value as any })}
            >
              <option value="PLANNED">योजनाबद्ध</option>
              <option value="ONGOING">सध्या चालू</option>
              <option value="COMPLETED">पूर्ण</option>
            </select>
          </div>
          <div className="flex justify-end space-x-2">
            <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 bg-gray-300 text-gray-800 rounded hover:bg-gray-400">
              रद्द करा
            </button>
            <button type="submit" className="px-4 py-2 bg-forest text-white rounded hover:bg-amber-800 transition">
              {editingProgram ? 'अपडेट करा' : 'जोडा'}
            </button>
          </div>
        </form>
      </Modal>}
    </div>
  );
};

export default Programs;
