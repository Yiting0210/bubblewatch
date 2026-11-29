/**
 * UI primitives built on Base UI (@base-ui/react), styled with the app's theme
 * tokens. Only the primitives BubbleWatch uses are kept (review 2026-11-29 P2 #12);
 * the scaffold's other primitives (Button, Dialog, Select, …) were removed.
 */

/* Utility */
export { cn } from '@/lib/utils'

/* Data display */
export { Avatar, AvatarImage, AvatarFallback } from './Avatar'

/* Feedback */
export { ToastProvider, useToast } from './Toast'

/* Overlay */
export {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuCheckboxItem, DropdownMenuRadioItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuGroup,
  DropdownMenuPortal, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuRadioGroup,
} from './DropdownMenu'
export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './Tooltip'
export { Popover, PopoverTrigger, PopoverContent, PopoverClose } from './Popover'
