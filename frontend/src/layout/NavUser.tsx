import { useState } from 'react'
import { Link } from 'react-router'
import { ChevronsUpDownIcon, KeyRoundIcon, LogOutIcon } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '@/components/ui/sidebar'
import {
  CHANGE_PASSWORD_LABEL,
  CHANGE_PASSWORD_PATH,
  SIGN_OUT_LABEL,
  SIGN_OUT_LOADING_LABEL,
  USER_MENU_LABEL,
} from './navigation'
import type { SignOutState } from './useSignOut'

interface NavUserProps {
  email: string
  signOutState: SignOutState
  changePasswordFullPage?: boolean
}

export function NavUser({
  email,
  signOutState,
  changePasswordFullPage = false,
}: NavUserProps) {
  const { isMobile } = useSidebar()
  const [open, setOpen] = useState(false)
  const { signingOut, error, signOut } = signOutState
  const initial = email.slice(0, 1).toUpperCase() || '?'

  function handleOpenChange(nextOpen: boolean) {
    if (signingOut) {
      return
    }
    setOpen(nextOpen)
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu open={open} onOpenChange={handleOpenChange}>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                aria-label={USER_MENU_LABEL}
                className="aria-expanded:bg-muted"
              />
            }
          >
            <Avatar>
              <AvatarFallback>{initial}</AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate text-xs font-medium">{email}</span>
            </div>
            <ChevronsUpDownIcon className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56 rounded-lg"
            side={isMobile ? 'bottom' : 'right'}
            align="end"
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <Avatar>
                    <AvatarFallback>{initial}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{email}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                render={
                  changePasswordFullPage ? (
                    <a
                      href={CHANGE_PASSWORD_PATH}
                      onClick={() => setOpen(false)}
                    />
                  ) : (
                    <Link
                      to={CHANGE_PASSWORD_PATH}
                      onClick={() => setOpen(false)}
                    />
                  )
                }
              >
                <KeyRoundIcon />
                {CHANGE_PASSWORD_LABEL}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                closeOnClick={false}
                nativeButton
                disabled={signingOut}
                aria-busy={signingOut ? true : undefined}
                onClick={signOut}
                render={<button type="button" />}
              >
                <LogOutIcon />
                {signingOut ? SIGN_OUT_LOADING_LABEL : SIGN_OUT_LABEL}
              </DropdownMenuItem>
            </DropdownMenuGroup>
            {error && (
              <Alert variant="destructive" className="mx-1 my-1 w-auto">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}
