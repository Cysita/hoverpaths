import { createRoot } from 'react-dom/client'
import { Menu } from '@base-ui/react/menu'

function Submenu({ name, label, items }) {
  return (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger data-row={name}>
        {label}<span aria-hidden="true">›</span>
      </Menu.SubmenuTrigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} alignOffset={-5}>
          <Menu.Popup aria-label={label}>
            {items.map(item => <Menu.Item key={item} data-format={item}>{item}</Menu.Item>)}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  )
}

function Artwork() {
  return (
    <Menu.Root>
      <Menu.Trigger data-launch>Artwork actions</Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="start">
          <Menu.Popup>
            <Submenu name="export" label="Export as" items={['PNG', 'JPEG', 'SVG', 'WebP', 'PDF']} />
            <Submenu name="copy" label="Copy as" items={['Image', 'Link']} />
            <Menu.Item>Rename</Menu.Item>
            <Menu.Item>Duplicate</Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

createRoot(document.getElementById('app')).render(<Artwork />)
