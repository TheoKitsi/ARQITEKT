import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, NavLink, Outlet, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ClipboardList,
  Code2,
  Rocket,
  Activity,
  ArrowLeft,
  ArrowRightCircle,
  PanelLeft,
  X,
} from 'lucide-react';
import { useGetProjectQuery } from '@/store/api/projectsApi';
import { useMigrateProjectMutation } from '@/store/api/projectsApi';
import { useGetReadinessQuery } from '@/store/api/requirementsApi';
import { Spinner } from '@/components/ui/Spinner';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Badge } from '@/components/ui/Badge';
import { useToast } from '@/components/ui/Toast';
import { RequirementsTree } from './RequirementsTree';
import { SearchBox } from './SearchBox';
import { ProgressTracker } from './ProgressTracker';
import { BCSummaryCard } from './BCSummaryCard';
import { useGetTreeQuery, type TreeNode } from '@/store/api/requirementsApi';
import styles from './ProjectLayout.module.css';

/* ------------------------------------------------------------------ */
/*  Tab definitions                                                    */
/* ------------------------------------------------------------------ */

interface TabDef {
  to: string;
  labelKey: string;
  icon: React.ReactNode;
}

const tabs: TabDef[] = [
  { to: 'plan', labelKey: 'tabPlan', icon: <ClipboardList size={16} /> },
  { to: 'develop', labelKey: 'tabDevelop', icon: <Code2 size={16} /> },
  { to: 'deploy', labelKey: 'tabDeploy', icon: <Rocket size={16} /> },
  { to: 'monitor', labelKey: 'tabMonitor', icon: <Activity size={16} /> },
];

/* ------------------------------------------------------------------ */
/*  Component                                                          */
/* ------------------------------------------------------------------ */

export function ProjectLayout() {
  const { t } = useTranslation();
  const { projectId } = useParams<{ projectId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { data: project, isLoading, isError } = useGetProjectQuery(projectId!);
  const { data: readiness } = useGetReadinessQuery(projectId!);
  const { data: tree } = useGetTreeQuery(projectId!);
  const [migrateProject, { isLoading: migrating }] = useMigrateProjectMutation();
  const requirementsComplete = (readiness?.approved ?? 0) >= 100;

  // Detect imported projects without ARQITEKT requirements structure
  const hasRequirements = project
    ? project.stats.bc + project.stats.sol + project.stats.us + project.stats.cmp + project.stats.fn > 0
    : true; // default to true while loading

  const handleMigrate = async () => {
    try {
      await migrateProject(projectId!).unwrap();
      showToast(t('migrateSuccess'), 'success');
    } catch {
      showToast(t('migrateFailed'), 'error');
    }
  };

  /* ---- Tree → Dialog bridge (passed to Outlet context) ---- */
  const [openNode, setOpenNode] = useState<TreeNode | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  const sidebarCloseRef = useRef<HTMLButtonElement>(null);
  const outletContext = useMemo(() => ({ openNode, setOpenNode }), [openNode]);

  const handleTreeOpen = useCallback((node: TreeNode) => {
    setOpenNode(node);
    setSidebarOpen(false);
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;
    sidebarCloseRef.current?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('keydown', handleEscape);
      sidebarToggleRef.current?.focus();
    };
  }, [sidebarOpen]);

  /* ---- Sidebar resize ---- */
  const [sidebarWidth, setSidebarWidth] = useState(360);
  const resizing = useRef(false);

  const handleResizeStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    resizing.current = true;
    const startX = e.clientX;
    const startW = sidebarWidth;

    const onMove = (ev: MouseEvent) => {
      if (!resizing.current) return;
      const newW = Math.min(Math.max(startW + ev.clientX - startX, 240), 600);
      setSidebarWidth(newW);
    };
    const onUp = () => {
      resizing.current = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  if (isLoading) {
    return (
      <div className={styles.center}>
        <Spinner size="lg" />
      </div>
    );
  }

  if (isError || !project) {
    return (
      <div className={styles.center}>
        <p className={styles.error}>{t('errorLoad')}</p>
        <Link to="/" className={styles.backLink}>
          <ArrowLeft size={14} />
          {t('backToProjects')}
        </Link>
      </div>
    );
  }

  /* ---- Migration gate: project has no ARQITEKT requirements ---- */
  if (!hasRequirements) {
    return (
      <div className={styles.center}>
        <div className={styles.migrateCard}>
          <Link to="/" className={styles.backLink}>
            <ArrowLeft size={14} />
            {t('backToProjects')}
          </Link>
          <h2 className={styles.migrateTitle}>{project.config.name}</h2>
          {project.config.description && (
            <p className={styles.migrateDesc}>{project.config.description}</p>
          )}
          <Badge lifecycle={project.config.lifecycle}>{t(project.config.lifecycle)}</Badge>
          <p className={styles.migrateExplain}>{t('migrateExplain')}</p>
          <ul className={styles.migrateList}>
            <li>{t('migrateStep1')}</li>
            <li>{t('migrateStep2')}</li>
            <li>{t('migrateStep3')}</li>
          </ul>
          <button
            className={styles.migrateBtnLg}
            onClick={handleMigrate}
            disabled={migrating}
          >
            <ArrowRightCircle size={18} />
            {migrating ? t('migrating') : t('migrateBtn')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.layout}>
      {sidebarOpen && (
        <button
          type="button"
          className={styles.sidebarBackdrop}
          onClick={() => setSidebarOpen(false)}
          aria-label={t('close')}
        />
      )}

      {/* Sidebar */}
      <aside
        id="requirements-sidebar"
        className={`${styles.sidebar} ${sidebarOpen ? styles.sidebarOpen : ''}`}
        style={{ width: sidebarWidth, minWidth: sidebarWidth }}
        role={sidebarOpen ? 'dialog' : undefined}
        aria-modal={sidebarOpen || undefined}
        aria-label={t('requirements')}
      >
        <div className={styles.sidebarTop}>
          <Link to="/" className={styles.backLink}>
            <ArrowLeft size={14} />
            {t('backToProjects')}
          </Link>
          <button
            type="button"
            className={styles.sidebarClose}
            ref={sidebarCloseRef}
            onClick={() => setSidebarOpen(false)}
            aria-label={t('close')}
          >
            <X size={18} />
          </button>
        </div>

        <h2 className={styles.projectName}>{project.config.name}</h2>

        {(project.config.description || project.config.lifecycle || project.config.github) && (
          <div className={styles.meta}>
            {project.config.description && (
              <p className={styles.metaDesc}>{project.config.description}</p>
            )}
            <div className={styles.metaRow}>
              {project.config.lifecycle && (
                <span className={styles.metaBadge}>{t(project.config.lifecycle)}</span>
              )}
              {project.config.github && (
                <a
                  className={styles.metaLink}
                  href={`https://github.com/${project.config.github}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  GitHub
                </a>
              )}
            </div>
            {project.config.tags && project.config.tags.length > 0 && (
              <div className={styles.metaRow}>
                {project.config.tags.map((tag) => (
                  <span key={tag} className={styles.metaTag}>{tag}</span>
                ))}
              </div>
            )}
          </div>
        )}

        <SearchBox
          projectId={projectId!}
          onSelect={(nodeId) => {
            if (!tree) return;
            const findById = (nodes: TreeNode[]): TreeNode | null => {
              for (const n of nodes) {
                if (n.id === nodeId) return n;
                const child = findById(n.children);
                if (child) return child;
              }
              return null;
            };
            const node = findById(tree);
            if (node) setOpenNode(node);
          }}
        />

        <nav className={styles.treeNav} aria-label={t('requirements')}>
          <RequirementsTree projectId={projectId!} onOpen={handleTreeOpen} />
        </nav>

        <ProgressTracker projectId={projectId!} onNextStep={() => navigate('plan')} />

        <BCSummaryCard projectId={projectId!} />
      </aside>

      {/* Resize handle */}
      <div
        className={styles.resizeHandle}
        onMouseDown={handleResizeStart}
        role="separator"
        aria-orientation="vertical"
      />

      {/* Main area */}
      <div className={styles.main}>
        <div className={styles.mainHeader}>
          <button
            type="button"
            className={styles.sidebarToggle}
            ref={sidebarToggleRef}
            onClick={() => setSidebarOpen(true)}
            aria-controls="requirements-sidebar"
            aria-expanded={sidebarOpen}
            aria-label={t('requirements')}
          >
            <PanelLeft size={17} />
            <span>{t('requirements')}</span>
          </button>
          <Breadcrumb
            items={[
              { label: t('projects', 'Projects'), to: '/' },
              { label: project.config.name, to: `/projects/${projectId}` },
              ...((() => {
                const seg = location.pathname.split('/').pop();
                const tab = tabs.find((tb) => tb.to === seg);
                return tab ? [{ label: t(tab.labelKey) }] : [];
              })()),
            ]}
          />
        </div>

        {/* Tab bar */}
        <nav className={styles.tabBar} aria-label={t('projectTabs')}>
          {tabs.map((tab) => {
            const isPlan = tab.to === 'plan';
            const dimmed = !isPlan && !requirementsComplete;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                className={({ isActive }) =>
                  `${styles.tab} ${isActive ? styles.tabActive : ''} ${dimmed ? styles.tabDimmed : ''}`
                }
                title={dimmed ? t('completeRequirementsFirst') : undefined}
                onClick={dimmed ? (e) => e.preventDefault() : undefined}
                aria-disabled={dimmed}
              >
                {tab.icon}
                <span>{t(tab.labelKey)}</span>
              </NavLink>
            );
          })}
        </nav>

        {/* Content */}
        <div className={styles.content}>
          <Outlet context={outletContext} />
        </div>
      </div>
    </div>
  );
}
