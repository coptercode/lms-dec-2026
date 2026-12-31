import { useCallback, useEffect, useState } from 'react';
import { Edit3, Layers, Loader2, Plus, RefreshCw } from 'lucide-react';
import { StatusBadge } from '../../components/ui/StatusBadge';
import { Modal } from '../../components/ui/Modal';
import { EmptyState, ErrorState, LoadingState } from '../../components/ui/StateViews';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { useToast } from '../../components/ui/toastContext';
import { platformService } from '../../services/platformService';
import { extractApiError } from '../../services/subjectCatalogService';
import type { BoardWithGrades } from '../../types/subjectCatalog';

export function BoardsPage() {
  const { showToast } = useToast();
  const [boards, setBoards] = useState<BoardWithGrades[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create / Edit Board modal
  const [boardFormOpen, setBoardFormOpen] = useState(false);
  const [editingBoard, setEditingBoard] = useState<BoardWithGrades | null>(null);
  const [boardName, setBoardName] = useState('');
  const [boardCode, setBoardCode] = useState('');
  const [boardDesc, setBoardDesc] = useState('');
  const [boardBusy, setBoardBusy] = useState(false);
  const [boardError, setBoardError] = useState<string | null>(null);

  // Toggle Board active confirmation
  const [toggleTarget, setToggleTarget] = useState<BoardWithGrades | null>(null);
  const [toggleBusy, setToggleBusy] = useState(false);

  // Add Grade modal
  const [gradeTargetBoard, setGradeTargetBoard] = useState<BoardWithGrades | null>(null);
  const [gradeNumber, setGradeNumber] = useState('9');
  const [gradeName, setGradeName] = useState('Class 9');
  const [gradeBusy, setGradeBusy] = useState(false);
  const [gradeError, setGradeError] = useState<string | null>(null);

  const loadBoards = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await platformService.listBoards();
      setBoards(list);
    } catch (err) {
      setError(extractApiError(err, 'Unable to load boards and grades.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBoards();
  }, [loadBoards]);

  const openCreateBoard = () => {
    setEditingBoard(null);
    setBoardName('');
    setBoardCode('');
    setBoardDesc('');
    setBoardError(null);
    setBoardFormOpen(true);
  };

  const openEditBoard = (board: BoardWithGrades) => {
    setEditingBoard(board);
    setBoardName(board.name);
    setBoardCode(board.code);
    setBoardDesc(board.description || '');
    setBoardError(null);
    setBoardFormOpen(true);
  };

  const handleSaveBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    setBoardError(null);
    const name = boardName.trim();
    const code = boardCode.trim().toUpperCase();
    const description = boardDesc.trim();

    if (name.length < 2 || name.length > 120) {
      setBoardError('Board name must be between 2 and 120 characters.');
      return;
    }
    if (code.length < 2 || code.length > 30) {
      setBoardError('Board code must be between 2 and 30 characters.');
      return;
    }

    setBoardBusy(true);
    try {
      if (editingBoard) {
        await platformService.updateBoard(editingBoard.id, {
          name,
          code,
          description: description || undefined,
        });
        showToast('success', `Updated board "${name}".`);
      } else {
        await platformService.createBoard({
          name,
          code,
          description: description || undefined,
          isActive: true,
        });
        showToast('success', `Created board "${name}" (${code}).`);
      }
      setBoardFormOpen(false);
      await loadBoards();
    } catch (err) {
      setBoardError(extractApiError(err, 'Failed to save board.'));
    } finally {
      setBoardBusy(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!toggleTarget) return;
    setToggleBusy(true);
    try {
      const nextActive = !toggleTarget.isActive;
      await platformService.updateBoard(toggleTarget.id, { isActive: nextActive });
      showToast(
        'success',
        `Board "${toggleTarget.name}" has been ${nextActive ? 'activated' : 'deactivated'}.`
      );
      setToggleTarget(null);
      await loadBoards();
    } catch (err) {
      showToast('error', extractApiError(err, 'Failed to update board status.'));
    } finally {
      setToggleBusy(false);
    }
  };

  const openAddGrade = (board: BoardWithGrades) => {
    const existingNums = new Set(board.grades.map((g) => g.gradeNumber));
    const suggested = [9, 10, 11, 12].find((n) => !existingNums.has(n)) ?? 9;
    setGradeTargetBoard(board);
    setGradeNumber(String(suggested));
    setGradeName(`Class ${suggested}`);
    setGradeError(null);
  };

  const handleSaveGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gradeTargetBoard) return;
    setGradeError(null);
    const num = Number(gradeNumber);
    const name = gradeName.trim();

    if (!Number.isInteger(num) || num < 1 || num > 12) {
      setGradeError('Grade number must be an integer between 1 and 12.');
      return;
    }
    if (name.length < 2 || name.length > 60) {
      setGradeError('Grade name must be between 2 and 60 characters.');
      return;
    }

    setGradeBusy(true);
    try {
      await platformService.createGrade(gradeTargetBoard.id, { gradeNumber: num, name });
      showToast('success', `Added ${name} to ${gradeTargetBoard.name}.`);
      setGradeTargetBoard(null);
      await loadBoards();
    } catch (err) {
      setGradeError(extractApiError(err, 'Failed to add grade level.'));
    } finally {
      setGradeBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Boards & Grade Levels</h2>
          <p className="mt-1 text-sm text-slate-600">
            Configure education boards (Tamil Nadu State Board, CBSE, ICSE, ISC) and Classes 9–12 grade levels.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void loadBoards()}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateBoard}
            className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New Board
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState message="Loading education boards..." />
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadBoards()} />
      ) : boards.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-5 w-5" aria-hidden="true" />}
          title="No boards configured yet"
          description="Create your education boards and add grade levels (Classes 9–12)."
          action={
            <button
              type="button"
              onClick={openCreateBoard}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Board
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {boards.map((board) => {
            const grades912 = [9, 10, 11, 12];
            const gradeMap = new Map(board.grades.map((g) => [g.gradeNumber, g]));
            const extraGrades = board.grades.filter((g) => g.gradeNumber < 9 || g.gradeNumber > 12);

            return (
              <div
                key={board.id}
                className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">{board.name}</h3>
                      <StatusBadge
                        label={board.isActive ? 'Active' : 'Inactive'}
                        variant={board.isActive ? 'success' : 'danger'}
                      />
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">{board.code}</p>
                    {board.description && (
                      <p className="mt-2 text-xs leading-relaxed text-slate-600">
                        {board.description}
                      </p>
                    )}
                  </div>
                </div>

                {/* Classes 9-12 matrix */}
                <div className="mt-4 border-t border-slate-100 pt-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Classes 9–12 Coverage
                    </p>
                    <button
                      type="button"
                      onClick={() => openAddGrade(board)}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                      Add Grade
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {grades912.map((gn) => {
                      const found = gradeMap.get(gn);
                      return (
                        <div
                          key={gn}
                          className={`rounded-lg border px-2.5 py-2 text-center text-xs ${
                            found
                              ? 'border-emerald-200 bg-emerald-50 font-medium text-emerald-800'
                              : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'
                          }`}
                        >
                          {found ? found.name : `Class ${gn} (missing)`}
                        </div>
                      );
                    })}
                  </div>
                  {extraGrades.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {extraGrades.map((g) => (
                        <StatusBadge key={g.id} label={g.name} variant="info" />
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => openEditBoard(board)}
                    className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setToggleTarget(board)}
                    className={`inline-flex min-h-8 items-center rounded-lg border px-3 py-1 text-xs font-medium ${
                      board.isActive
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    {board.isActive ? 'Deactivate' : 'Activate'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Board Modal */}
      <Modal
        open={boardFormOpen}
        title={editingBoard ? 'Edit Education Board' : 'Create Education Board'}
        busy={boardBusy}
        onClose={() => setBoardFormOpen(false)}
      >
        <form onSubmit={handleSaveBoard} className="space-y-4">
          {boardError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {boardError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">Board Name</label>
            <input
              type="text"
              required
              value={boardName}
              onChange={(e) => setBoardName(e.target.value)}
              placeholder="e.g. Tamil Nadu State Board"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Board Code</label>
            <input
              type="text"
              required
              value={boardCode}
              onChange={(e) => setBoardCode(e.target.value.toUpperCase())}
              placeholder="e.g. TN_STATE"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 font-mono text-sm uppercase"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Description</label>
            <textarea
              rows={2}
              value={boardDesc}
              onChange={(e) => setBoardDesc(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={boardBusy}
              onClick={() => setBoardFormOpen(false)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={boardBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {boardBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {editingBoard ? 'Save Changes' : 'Create Board'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add Grade Modal */}
      <Modal
        open={Boolean(gradeTargetBoard)}
        title={`Add Grade Level — ${gradeTargetBoard?.name || ''}`}
        subtitle="Note: Grade levels can be added and listed; backend currently does not expose grade edit/delete endpoints."
        busy={gradeBusy}
        onClose={() => setGradeTargetBoard(null)}
      >
        <form onSubmit={handleSaveGrade} className="space-y-4">
          {gradeError && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              {gradeError}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-slate-700">Grade Number (1–12)</label>
            <input
              type="number"
              min={1}
              max={12}
              required
              value={gradeNumber}
              onChange={(e) => {
                setGradeNumber(e.target.value);
                setGradeName(`Class ${e.target.value}`);
              }}
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700">Display Name</label>
            <input
              type="text"
              required
              value={gradeName}
              onChange={(e) => setGradeName(e.target.value)}
              placeholder="e.g. Class 10"
              className="mt-1 min-h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={gradeBusy}
              onClick={() => setGradeTargetBoard(null)}
              className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={gradeBusy}
              className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {gradeBusy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Add Grade
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        title={toggleTarget?.isActive ? 'Deactivate Board?' : 'Activate Board?'}
        message={
          toggleTarget?.isActive
            ? `Deactivating "${toggleTarget.name}" prevents registering new schools or mapping new offerings on this board while preserving existing data.`
            : `Activating "${toggleTarget?.name}" re-enables school registration and subject mapping on this board.`
        }
        confirmLabel={toggleTarget?.isActive ? 'Deactivate' : 'Activate'}
        variant={toggleTarget?.isActive ? 'danger' : 'default'}
        loading={toggleBusy}
        onConfirm={() => void handleConfirmToggle()}
        onCancel={() => setToggleTarget(null)}
      />
    </div>
  );
}
