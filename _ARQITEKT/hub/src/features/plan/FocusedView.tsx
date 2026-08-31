import { useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Pencil, ArrowRight, CheckCircle2, Plus } from 'lucide-react';
import type { TreeNode } from '@/store/api/requirementsApi';
import { useGetTreeQuery, useGetStatsQuery, useGetReadinessQuery, useCreateBusinessCaseMutation } from '@/store/api/requirementsApi';
import { Badge } from '@/components/ui/Badge';
import styles from './FocusedView.module.css';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface FocusedViewProps {
  projectId: string;
  selectedNode: TreeNode | null;
  onOpenNode: (node: TreeNode) => void;
  onAddChild: (parentNode: TreeNode) => void;
}

/* ------------------------------------------------------------------ */
/*  Type variant                                                       */
/* ------------------------------------------------------------------ */

const TYPE_VARIANT: Record<string, 'default' | 'info' | 'warning' | 'success' | 'gold' | 'error'> = {
  BC: 'gold', SOL: 'info', US: 'success', CMP: 'warning',
  FN: 'default', UI: 'info', CONV: 'default', INF: 'default', ADR: 'default',
  NTF: 'default', FBK: 'error',
};

const STATUS_VARIANT: Record<string, 'default' | 'warning' | 'success'> = {
  idea: 'default', draft: 'default', review: 'warning', approved: 'success', implemented: 'success',
};

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function FocusedView({ projectId, selectedNode, onOpenNode, onAddChild }: FocusedViewProps) {
  const { t } = useTranslation();
  const { data: tree } = useGetTreeQuery(projectId);
  const { data: stats } = useGetStatsQuery(projectId);
  const { data: readiness } = useGetReadinessQuery(projectId);
  const [createBC] = useCreateBusinessCaseMutation();

  /* Derive next step hint from stats */
  const nextHint = useMemo(() => {
    if (!stats) return { label: t('onboardHint'), type: '', done: false };
    if (!stats.bc) return { label: t('progressStep1'), type: 'BC', done: false };
    if (!stats.sol) return { label: t('progressStep2'), type: 'SOL', done: false };
    if (!stats.us) return { label: t('progressStep3'), type: 'US', done: false };
    if (!stats.cmp) return { label: t('progressStep4'), type: 'CMP', done: false };
    if (!stats.fn) return { label: t('progressStep5'), type: 'FN', done: false };
    return { label: t('progressComplete'), type: 'CODE', done: true };
  }, [stats, t]);

  /* Find full node with children from tree data */
  const fullNode = useMemo(() => {
    if (!selectedNode || !tree) return null;
    const findById = (nodes: TreeNode[]): TreeNode | null => {
      for (const n of nodes) {
        if (n.id === selectedNode.id) return n;
        const child = findById(n.children);
        if (child) return child;
      }
      return null;
    };
    return findById(tree);
  }, [selectedNode, tree]);

  /* Find first node of a given type in tree */
  const findByType = useCallback((type: string): TreeNode | null => {
    if (!tree) return null;
    const search = (nodes: TreeNode[]): TreeNode | null => {
      for (const n of nodes) {
        if (n.type === type) return n;
        const child = search(n.children);
        if (child) return child;
      }
      return null;
    };
    return search(tree);
  }, [tree]);

  /* Get Started click: open the first artifact of the needed type, or create it */
  const handleGetStarted = useCallback(async () => {
    const targetType = nextHint.type;
    if (!targetType) return;
    if (!tree) return;

    // Try to find an existing node of the target type
    const node = findByType(targetType);
    if (node) {
      onOpenNode(node);
      return;
    }

    // No BC exists yet — scaffold one and open it
    if (targetType === 'BC') {
      try {
        const created = await createBC({ projectId, title: 'Business Case' }).unwrap();
        onOpenNode({ ...created, children: [] });
      } catch {
        // Silently ignore (e.g. 409 when BC already exists)
      }
      return;
    }

    // For SOL/US/CMP/FN: find the nearest parent and trigger the add-child flow
    // SOL needs BC, US needs SOL, CMP needs US, FN needs CMP
    const parentTypeMap: Record<string, string> = {
      SOL: 'BC', US: 'SOL', CMP: 'US', FN: 'CMP',
    };
    const parentType = parentTypeMap[targetType];
    if (parentType) {
      const parentNode = findByType(parentType);
      if (parentNode) {
        onAddChild(parentNode);
        return;
      }
    }

    // Fallback: open BC if it exists
    const bcNode = findByType('BC');
    if (bcNode) {
      onOpenNode(bcNode);
    }
  }, [nextHint.type, tree, findByType, onOpenNode, onAddChild, createBC, projectId]);

  /* ---- Welcome screen → Guided Card ---- */
  if (!fullNode) {
    const readinessPercent = readiness?.authored ?? 0;
    return (
      <div className={styles.welcome}>
        <div className={styles.guidedCard}>
          {nextHint.done ? (
            <>
              <CheckCircle2 size={32} className={styles.guidedDoneIcon} />
              <h3 className={styles.guidedTitle}>{t('allDone')}</h3>
              <p className={styles.guidedHint}>{nextHint.label}</p>
            </>
          ) : (
            <>
              <h3 className={styles.guidedTitle}>{t('planNextStep')}</h3>
              <p className={styles.guidedHint}>{nextHint.label}</p>
            </>
          )}
          {readiness != null && (
            <div className={styles.guidedProgress}>
              <div className={styles.guidedTrack}>
                <div
                  className={styles.guidedFill}
                  style={{ width: `${Math.min(readinessPercent, 100)}%` }}
                />
              </div>
              <span className={styles.guidedPct}>
                {Math.round(readinessPercent)}%
              </span>
            </div>
          )}
          {!nextHint.done && (
            <button type="button" className={styles.guidedCta} onClick={handleGetStarted}>
              {t('getStarted')} <ArrowRight size={14} />
            </button>
          )}
        </div>
      </div>
    );
  }

  /* ---- Node context ---- */
  const children = fullNode.children;

  /* Which types support adding children? */
  const canAddChild = ['BC', 'SOL', 'US', 'CMP'].includes(fullNode.type);
  const childTypeLabel: Record<string, string> = {
    BC: t('statSOL'), SOL: t('statUS'), US: t('statCMP'), CMP: t('statFN'),
  };

  return (
    <section className={styles.focused}>
      {/* Selected node header */}
      <div className={styles.nodeHeader}>
        <Badge variant={TYPE_VARIANT[fullNode.type] ?? 'default'}>{fullNode.type}</Badge>
        <span className={styles.nodeId}>{fullNode.id}</span>
        <h3 className={styles.nodeTitle}>{fullNode.title}</h3>
        <button
          type="button"
          className={styles.editBtn}
          onClick={() => onOpenNode(fullNode)}
          aria-label={t('edit')}
        >
          <Pencil size={14} />
        </button>
        {canAddChild && (
          <button
            type="button"
            className={styles.addChildBtn}
            onClick={() => onAddChild(fullNode)}
            aria-label={t('addChild')}
          >
            <Plus size={14} /> {childTypeLabel[fullNode.type]}
          </button>
        )}
      </div>

      {/* Children cards */}
      <div className={styles.childGrid}>
        {children.map((child) => (
          <button
            key={child.id}
            type="button"
            className={styles.childCard}
            onClick={() => onOpenNode(child)}
          >
            <div className={styles.childHeader}>
              <Badge variant={TYPE_VARIANT[child.type] ?? 'default'}>{child.type}</Badge>
              <span className={styles.childId}>{child.id}</span>
              <Badge variant={STATUS_VARIANT[child.status] ?? 'default'}>{child.status}</Badge>
            </div>
            <span className={styles.childTitle}>{child.title}</span>
            {child.children.length > 0 && (
              <span className={styles.childSub}>
                {child.children.length} {t('detailChildren')}
              </span>
            )}
          </button>
        ))}
        {canAddChild && (
          <button
            type="button"
            className={styles.addCard}
            onClick={() => onAddChild(fullNode)}
          >
            <Plus size={20} />
            <span>{t('addChild')}</span>
          </button>
        )}
      </div>
      {children.length === 0 && !canAddChild && (
        <p className={styles.emptyChildren}>{t('noRequirements')}</p>
      )}
    </section>
  );
}
