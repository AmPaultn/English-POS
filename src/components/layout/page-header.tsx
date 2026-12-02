import { SidebarTrigger } from '../ui/sidebar';
import { useMobile } from '@/hooks/use-mobile';

type PageHeaderProps = {
    title: string;
    description?: string;
    children?: React.ReactNode;
};

export default function PageHeader({ title, description, children }: PageHeaderProps) {
    const isMobile = useMobile();

    return (
        <div className="flex items-center justify-between p-4 bg-card rounded-lg shadow-sm -m-4 mb-4">
            <div className="flex flex-col gap-0.5">
                <div className="flex items-center gap-2">
                    {isMobile && <SidebarTrigger />}
                    <h1 className="text-2xl font-bold font-headline">{title}</h1>
                </div>
                {description && <p className="text-xs text-muted-foreground">{description}</p>}
            </div>
            {children && <div className="flex items-center gap-2">{children}</div>}
        </div>
    );
}
