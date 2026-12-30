import { useEffect } from 'react'

const QUESTION = 'Vos modifications ne sont pas enregistrées. Quitter la page quand même ?'

/** Asks before leaving, by any of the three ways a browser leaves a Next page. */
export function useUnsavedWarning(isDirty: boolean) {
  useEffect(() => {
    if (!isDirty) return

    // Closing or reloading the tab: the browser asks with its own words.
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault()

    // Next's links do not unload the page.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element).closest('a')
      const isNewTab = link?.target === '_blank' || event.metaKey || event.ctrlKey || event.shiftKey
      // A link in a text being written goes nowhere.
      if (!link || link.isContentEditable || isNewTab || event.defaultPrevented) return
      if (window.confirm(QUESTION)) return
      event.preventDefault()
      event.stopPropagation()
    }

    // Back and forward. Browsers without the Navigation API leave without asking.
    const onNavigate = (event: Event & { navigationType?: string }) => {
      if (event.navigationType !== 'traverse' || !event.cancelable) return
      if (!window.confirm(QUESTION)) event.preventDefault()
    }

    const { navigation } = window as Window & { navigation?: EventTarget }
    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true)
    navigation?.addEventListener('navigate', onNavigate)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
      navigation?.removeEventListener('navigate', onNavigate)
    }
  }, [isDirty])
}
