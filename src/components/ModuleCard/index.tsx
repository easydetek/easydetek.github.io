import React, {type ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type ModuleCardProps = {
  className?: string;
  description?: string;
  href: string;
  image: string;
  title: string;
};

/** 模组目录用的图文卡片；仍然是一个指向产品文档的链接。 */
export default function ModuleCard({
  className,
  description,
  href,
  image,
  title,
}: ModuleCardProps): ReactNode {
  const imageSrc = useBaseUrl(image);
  const {
    i18n: {currentLocale},
  } = useDocusaurusContext();
  const alt =
    currentLocale === 'en'
      ? `${title} module product photo`
      : `${title} 模组产品图`;
  return (
    <Link
      href={href}
      className={clsx('card module-card', styles.card, className)}>
      <span className={styles.thumbnail}>
        <img
          src={imageSrc}
          alt={alt}
          width={480}
          height={320}
          loading="lazy"
          decoding="async"
        />
      </span>
      <span className={styles.copy}>
        <Heading as="h2" className={styles.title} title={title}>
          {title}
        </Heading>
        {description && <span className={styles.description}>{description}</span>}
      </span>
    </Link>
  );
}
