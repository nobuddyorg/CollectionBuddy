'use client';

import { useI18n } from '../../i18n/useI18n';
import { IconType } from '../Icon';
import { buttonClasses } from '../ui/buttonClasses';
import {
  AddChip,
  AddGroup,
  ValueChoice,
  type Option,
} from './SuggestionOptions';
import {
  countToTake,
  withAll,
  withText,
  type Chips,
  type FormFields,
} from './suggestionChips';

/** What is on offer, each part filling the form only when pressed: what would replace something beside what it replaces, then what only adds. */
export function SuggestionChips({
  chips,
  form,
  onFill,
}: {
  chips: Chips;
  form: FormFields;
  onFill: (fields: Partial<FormFields>) => void;
}) {
  const { t } = useI18n();
  const { tags, texts, previousTitle, previousPlace } = chips;
  const optionsFor = (testId: string, values: string[], previous: string) => [
    ...values.map((value): Option => ({ testId, value })),
    ...(previous
      ? [
          {
            testId: `${testId}-before`,
            value: previous,
            mark: t('suggestions.as_before'),
          },
        ]
      : []),
  ];
  // The fields that take one value.
  const fields = [
    {
      testId: 'suggestion-names',
      label: t('item_create.title'),
      replace: t('suggestions.replace_title'),
      choose: t('suggestions.choose_title'),
      now: form.title,
      options: optionsFor(
        'suggestion-title',
        [...chips.titles, ...chips.replacingTitles, ...chips.otherTitles],
        previousTitle,
      ),
      onUse: (title: string) => onFill({ title }),
    },
    {
      testId: 'suggestion-places',
      label: t('item_create.place'),
      replace: t('suggestions.replace_place'),
      choose: t('suggestions.choose_place'),
      now: form.place,
      options: optionsFor(
        'suggestion-place',
        [...chips.places, ...chips.replacingPlaces, ...chips.otherPlaces],
        previousPlace,
      ),
      onUse: (place: string) => onFill({ place }),
    },
  ].filter(({ options }) => options.length > 0);
  const replacing = fields.filter(({ now }) => now.trim() !== '');
  const filling = fields.filter((field) => !replacing.includes(field));
  const choosing = filling.filter(({ options }) => options.length > 1);
  const adding = filling.filter(({ options }) => options.length === 1);
  return (
    <div className="space-y-2 empty:hidden">
      {countToTake(chips) > 1 && (
        <button
          type="button"
          data-testid="suggestions-use-all"
          onClick={() => onFill(withAll(form, chips))}
          className={buttonClasses()}
        >
          {replacing.length > 0
            ? t('suggestions.use_all_new')
            : t('suggestions.use_all')}
        </button>
      )}
      {replacing.map(({ testId, replace, now, options, onUse }) => (
        <ValueChoice
          key={testId}
          testId={testId}
          heading={replace}
          now={now}
          icon={IconType.ArrowRight}
          action={replace}
          options={options}
          onUse={onUse}
        />
      ))}
      {choosing.map(({ testId, label, choose, options, onUse }) => (
        <ValueChoice
          key={testId}
          testId={testId}
          heading={choose}
          now=""
          icon={IconType.Plus}
          action={`${t('suggestions.add')}: ${label}`}
          options={options}
          onUse={onUse}
        />
      ))}
      {adding.length + tags.length + texts.length > 0 && (
        <AddGroup>
          {adding.map(({ testId, label, options: [option], onUse }) => (
            <AddChip
              key={testId}
              label={label}
              option={option}
              onUse={() => onUse(option.value)}
            />
          ))}
          {tags.map(({ tag, isNew }) => (
            <AddChip
              key={tag}
              label={t('suggestions.tag')}
              option={{
                testId: 'suggestion-tag',
                value: tag,
                mark: isNew ? t('suggestions.new_tag') : undefined,
              }}
              onUse={() => onFill({ tags: [...form.tags, tag] })}
            />
          ))}
          {texts.map((text) => (
            <AddChip
              key={text}
              label={t('suggestions.text')}
              option={{ testId: 'suggestion-text', value: text }}
              onUse={() =>
                onFill({ description: withText(form.description, text) })
              }
            />
          ))}
        </AddGroup>
      )}
    </div>
  );
}
