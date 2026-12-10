    if (typeof window !== 'undefined' && window.__PA_TEST__) {
      window.__PA_COMPONENTS__ = { NineFormCard, QuestionsCard, AssessmentCard, DisclosurePane, DocumentCard, SendCard, SearchCard, StageRail, BulkPane, computeStage, cardsForStage, unwrapArtifact, LauncherPane, WorkbenchPage, Section, InboxCard, ComposerBar, ChatBubbles, AgentReply, RunProgress, MailInboxPane, CasePane, BoardPane, KernelPane, AmbientPane, VaultPanel, MailPanel, ImapPanel, TutorialPane, ContactPane, Section }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const layout = ctx.get('layout')
        if (layout && typeof layout.selectPanel === 'function') {
          selectPanel = panelId => layout.selectPanel(panelId)
        }
        ctx.effect(() => {
          const offMain = ctx.slots.inject('main', () => ctx.slots.register({
            name: 'main', key: 'patent-agent',
          }, PanelRoot))
          const offNav = ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
            name: 'sidebar.panellist', id: 'patent-agent', order: 20, label: () => '专利智能体',
          }, PatentIcon))
          const offSection = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section', id: 'patent-agent', order: 32, label: () => '专利智能体',
          }, Section))
          return () => { offMain(); offNav(); offSection() }
        }, 'patent-agent ui')
      },
    }
  },
})
