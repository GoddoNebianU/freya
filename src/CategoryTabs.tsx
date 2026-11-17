type Props = {
  categories: string[];
  active: string | null;
  onSelect: (category: string) => void;
};

export default function CategoryTabs({ categories, active, onSelect }: Props) {
  return (
    <nav className="category-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-contain">
      {categories.map((category) => (
        <button
          key={category}
          type="button"
          aria-pressed={category === active}
          onClick={() => onSelect(category)}
          className={`shrink-0 cursor-pointer rounded-full px-3.5 py-1.5 text-sm transition ${
            category === active
              ? 'bg-white font-semibold text-black'
              : 'bg-white/[0.06] text-white/55 hover:bg-white/10 hover:text-white/80'
          }`}
        >
          {category}
        </button>
      ))}
    </nav>
  );
}
