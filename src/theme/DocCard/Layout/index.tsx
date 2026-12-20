import React, {type ComponentProps, type ReactNode} from 'react';
import clsx from 'clsx';
import OriginalDocCardLayout from '@theme-original/DocCard/Layout';
import ModuleCard from '@site/src/components/ModuleCard';
import {
  getModuleModel,
  getModuleThumbnail,
} from '@site/src/data/moduleThumbnails';

type LayoutProps = ComponentProps<typeof OriginalDocCardLayout>;

/**
 * 只换已核对图片的模组卡片。其他产品线、及未收录型号的模组卡片
 * 继续走 Docusaurus 原生 Layout，图标、文案和链接行为不变。
 */
export default function DocCardLayout(props: LayoutProps): ReactNode {
  const model = getModuleModel(props.href);
  const image = getModuleThumbnail(props.href);
  if (!model || !image) {
    return (
      <OriginalDocCardLayout
        {...props}
        className={clsx(props.className, model && 'module-card-fallback')}
      />
    );
  }
  return (
    <ModuleCard
      className={props.className}
      description={props.description}
      href={props.href}
      image={image}
      title={props.title}
    />
  );
}
