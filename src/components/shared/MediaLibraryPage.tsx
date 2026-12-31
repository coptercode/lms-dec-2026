import React, { useState } from 'react';
import {
  Archive,
  Download,
  Edit3,
  Eye,
  FolderOpen,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useLMS } from '../../context/LMSContext';
import { BoardId, MediaAsset } from '../../types/lms';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Modal,
  SectionHeader,
} from '../ui/Primitives';

const CONTENT_TYPES: MediaAsset['contentType'][] = [
  'Notes', 'PDF', 'Presentation', 'Document', 'Image', 'Audio', 'Video', 'Worksheet', 'Lab Manual', 'Interactive Resource',
];

export const MediaLibraryPage: React.FC = () => {
  const {
    role,
    media,
    addMediaAsset,
    toggleMediaArchive,
    deleteMedia,
    renameMedia,
    pushToast,
  } = useLMS();

  const canManage = role === 'teacher' || role === 'reviewer' || role === 'school_admin' || role === 'super_admin';

  const [search, setSearch] = useState('');
  const [boardFilter, setBoardFilter] = useState('ALL');
  const [classFilter, setClassFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [langFilter, setLangFilter] = useState('ALL');
  const [showArchived, setShowArchived] = useState(false);

  const [previewItem, setPreviewItem] = useState<MediaAsset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaAsset | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<MediaAsset['contentType']>('Notes');
  const [newBoard, setNewBoard] = useState<BoardId>('TN_STATE');
  const [renameTarget, setRenameTarget] = useState<MediaAsset | null>(null);
  const [renameText, setRenameText] = useState('');

  const filtered = media.filter((m) => {
    if (showArchived !== m.archived) return false;
    if (boardFilter !== 'ALL' && m.board !== boardFilter) return false;
    if (classFilter !== 'ALL' && String(m.classLevel) !== classFilter) return false;
    if (typeFilter !== 'ALL' && m.contentType !== typeFilter) return false;
    if (langFilter !== 'ALL' && m.language !== langFilter) return false;
    const q = search.toLowerCase();
    return !q || m.title.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q) || m.chapter.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5">
      <SectionHeader
        title="Content & Media Library"
        subtitle="Notes, PDFs, presentations, audio, video, worksheets, lab manuals & interactive resources"
        actions={
          canManage && (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <Upload className="h-3.5 w-3.5" /> Upload Resource
            </Button>
          )
        }
      />

      {/* Search & Multi-Facet Filters */}
      <Card className="p-4 space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by title, subject, chapter, topic..." className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-xs">
          <select value={boardFilter} onChange={(e) => setBoardFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Boards</option>
            <option value="TN_STATE">TN State</option>
            <option value="CBSE">CBSE</option>
            <option value="ICSE">ICSE</option>
            <option value="ISC">ISC</option>
          </select>
          <select value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Classes</option>
            <option value="9">Class 9</option>
            <option value="10">Class 10</option>
            <option value="11">Class 11</option>
            <option value="12">Class 12</option>
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Types</option>
            {CONTENT_TYPES.map((ct) => <option key={ct}>{ct}</option>)}
          </select>
          <select value={langFilter} onChange={(e) => setLangFilter(e.target.value)} className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white">
            <option value="ALL">All Languages</option>
            <option value="English">English</option>
            <option value="Tamil">Tamil</option>
            <option value="Bilingual">Bilingual</option>
          </select>
          <button
            onClick={() => setShowArchived(!showArchived)}
            className={`px-2.5 py-1.5 rounded-lg border font-medium ${showArchived ? 'bg-slate-900 text-white border-slate-900' : 'bg-white text-slate-700 border-slate-300'}`}
          >
            {showArchived ? 'Showing Archived' : 'View Archived'}
          </button>
        </div>
      </Card>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title="No matching resources"
          description="Adjust your board, class, language, or content type filters."
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <Card key={item.id} className="p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                  <Badge tone="blue">{item.contentType}</Badge>
                  <Badge tone={item.lifecycle === 'Published' ? 'green' : item.lifecycle === 'Review' ? 'amber' : 'slate'}>{item.lifecycle}</Badge>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                <p className="text-xs text-slate-500 mt-1">{item.board} · Cl {item.classLevel} · {item.subject} · {item.language}</p>
                <p className="text-[11px] text-slate-400 mt-0.5">{item.chapter} · {item.version} · {item.sizeLabel}</p>
                <div className="flex flex-wrap gap-1 mt-2">
                  {item.tags.map((tg) => (
                    <span key={tg} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">#{tg}</span>
                  ))}
                </div>
              </div>
              <div className="pt-2 border-t border-slate-100 flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setPreviewItem(item)}>
                  <Eye className="h-3 w-3" /> Preview
                </Button>
                {item.downloadPermitted && (
                  <Button size="sm" variant="ghost" onClick={() => pushToast(`Downloading ${item.title}`, 'success')}>
                    <Download className="h-3 w-3" />
                  </Button>
                )}
                {canManage && (
                  <>
                    <Button size="sm" variant="ghost" onClick={() => { setRenameTarget(item); setRenameText(item.title); }} title="Rename">
                      <Edit3 className="h-3 w-3" />
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => toggleMediaArchive(item.id, !item.archived)} title={item.archived ? 'Restore' : 'Archive'}>
                      {item.archived ? <RotateCcw className="h-3 w-3" /> : <Archive className="h-3 w-3" />}
                    </Button>
                    <Button size="sm" variant="ghost" className="text-rose-600 hover:bg-rose-50" onClick={() => setDeleteTarget(item)} title="Delete">
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  </>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Preview Modal */}
      <Modal
        open={!!previewItem}
        onClose={() => setPreviewItem(null)}
        title={previewItem?.title || ''}
        subtitle={previewItem ? `${previewItem.contentType} · ${previewItem.version} · Mapped to ${previewItem.board} Class ${previewItem.classLevel}` : ''}
        footer={<Button variant="outline" onClick={() => setPreviewItem(null)}>Close</Button>}
      >
        {previewItem && (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-lg text-center space-y-2">
            <p className="text-sm font-semibold text-slate-900">{previewItem.title}</p>
            <p className="text-xs text-slate-600">{previewItem.subject} → {previewItem.chapter} → {previewItem.topic}</p>
            <p className="text-xs text-slate-500">Language: {previewItem.language} · Uploaded by {previewItem.uploadedBy}</p>
            {previewItem.aiGenerated && <Badge tone="violet">AI-Generated Resource</Badge>}
          </div>
        )}
      </Modal>

      {/* Upload Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload & Map Resource"
        footer={
          <>
            <Button variant="outline" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button onClick={() => {
              if (!newTitle.trim()) return;
              addMediaAsset({
                title: newTitle,
                contentType: newType,
                board: newBoard,
                classLevel: 12,
                subject: 'Physics',
                chapter: 'Current Electricity',
                topic: 'General',
                language: 'Bilingual',
                version: 'v1.0',
                sizeLabel: '1.4 MB',
                uploadedBy: 'Faculty Upload',
                downloadPermitted: true,
                archived: false,
                tags: ['New'],
                lifecycle: 'Draft',
                sourceVerified: false,
              });
              setNewTitle('');
              setUploadOpen(false);
            }}>Save as Draft</Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Resource Title</label>
            <input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="e.g., Chapter 2 Formula Sheet" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Content Type</label>
              <select value={newType} onChange={(e) => setNewType(e.target.value as MediaAsset['contentType'])} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                {CONTENT_TYPES.map((ct) => <option key={ct}>{ct}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Board</label>
              <select value={newBoard} onChange={(e) => setNewBoard(e.target.value as BoardId)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white">
                <option value="TN_STATE">TN State</option>
                <option value="CBSE">CBSE</option>
                <option value="ICSE">ICSE</option>
                <option value="ISC">ISC</option>
              </select>
            </div>
          </div>
        </div>
      </Modal>

      {/* Rename Modal */}
      <Modal
        open={!!renameTarget}
        onClose={() => setRenameTarget(null)}
        title="Rename Resource"
        size="sm"
        footer={
          <>
            <Button variant="outline" onClick={() => setRenameTarget(null)}>Cancel</Button>
            <Button onClick={() => { if (renameTarget) renameMedia(renameTarget.id, renameText); setRenameTarget(null); }}>Save Name</Button>
          </>
        }
      >
        <input value={renameText} onChange={(e) => setRenameText(e.target.value)} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg" />
      </Modal>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => deleteTarget && deleteMedia(deleteTarget.id)}
        title="Delete Resource Permanently?"
        description={`"${deleteTarget?.title}" will be removed from the library. Consider archiving if historical audit retention is needed.`}
        confirmLabel="Delete Permanently"
        variant="danger"
      />
    </div>
  );
};
