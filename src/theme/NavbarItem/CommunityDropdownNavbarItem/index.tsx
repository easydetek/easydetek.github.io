import React, {useEffect, useRef, useState} from 'react';
import clsx from 'clsx';
import NavbarItem from '@theme/NavbarItem';
import DropdownNavbarItem, {type Props} from '@theme/NavbarItem/DropdownNavbarItem';

export default function CommunityDropdownNavbarItem(props: Props) {
  const [open, setOpen] = useState(false);
  const dropdown = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function closeOutside(event: Event) {
      if (!dropdown.current?.contains(event.target as Node)) setOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    }

    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  if (props.mobile) return <DropdownNavbarItem {...props} />;

  return (
    <div
      ref={dropdown}
      className={clsx('navbar__item dropdown dropdown--right', open && 'dropdown--show')}>
      <button
        ref={trigger}
        type="button"
        className="clean-btn navbar__link"
        // Infima 默认禁止无 href 的 navbar__link 接收指针事件。
        style={{pointerEvents: 'auto', font: 'inherit'}}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}>
        {props.label}
      </button>
      <ul className="dropdown__menu">
        {props.items.map((item, i) => (
          <NavbarItem key={i} isDropdownItem {...item} onClick={() => setOpen(false)} />
        ))}
      </ul>
    </div>
  );
}
