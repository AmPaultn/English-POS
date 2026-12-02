'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { 
    Calendar, ArrowRight, MapPin, Users, Briefcase, 
    Coffee, Wifi, CheckCircle, Phone, Mail, 
    Facebook, Twitter, Instagram, Linkedin, Menu, X, Loader2, Printer, MonitorPlay, Wind,
    Utensils, Sun, Sofa, PhoneCall, Presentation, Target, Globe
} from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import { Product } from '@/lib/types';
import { cn, hexToHsl } from '@/lib/utils';
import { Logo } from '@/components/logo';
import { DynamicHead } from '@/components/dynamic-head';

// --- COMPREHENSIVE TRANSLATION DICTIONARY ---
const translations = {
  en: {
    navSpaces: "Our Spaces", navAmenities: "Amenities", navPricing: "Pricing", navLogin: "Member Login",
    heroTitle1: "Welcome to your ", heroTitle2: "local office.",
    heroSub: "Conveniently located with flexible spaces that stimulate productivity and collaboration.",
    btnBook: "Book a Meeting Space", btnJoin: "Join",
    
    // Spaces
    spacesTitle: "Workspace Solutions", spacesSub: "Designed for you to focus and get the job done!",
    space1Title: "Open Space",
    space1Desc: "We have 400 Square Meters of open space for you to work in. Our members benefit from individual desks, high speed internet and free coffee. Maximize your efforts by working in our open space.",
    space2Title: "Private Offices",
    space2Desc: "It's time for you to get your own space! Do not worry about all the administrative tasks of paying rent, electric, water and internet. Let us take care of this for you!",
    space3Title: "Meeting Rooms",
    space3Desc: "Perfect for trainings, team meetings and hackathons! Benefit from screens, whiteboards, coffee, wifi and comfortable chairs all ready for you to use.",
    
    // Amenities
    amenitiesTitle: "Included Amenities", amenitiesSub: "Everything you need is already here.",
    amenityWifi: "Fiber Optic Internet", amenityCoffee: "Free Drinks", amenityAc: "Air Conditioner",
    amenityPrint: "Photocopy / Scanner", amenityScreen: "Presentation Equipment", amenityFocus: "Focus Room",
    amenityKitchen: "Kitchen", amenityTerrace: "Terrace", amenityBreak: "Break Area",
    amenityCall: "Call Boxes", amenityConf: "Conference Room",

    // Pricing & Memberships
    pricingTitle: "Memberships & Passes", pricingSub: "Choose a plan that scales with you.",
    pricingPasses: "Short-Term Passes", pricingMonthly: "Monthly Memberships",
    featDedicated: "Dedicated Workstation", featOpen: "Open Workspace Seating",
    featBooth: "h Phone Booth / day", featMeeting: "h Meeting Room / week", featConf: "h Conference Room",
    tierFallback: "Tier Membership", mostPopular: "Most Popular",
  },
  fr: {
    navSpaces: "Nos Espaces", navAmenities: "Équipements", navPricing: "Tarifs", navLogin: "Espace Membre",
    heroTitle1: "Bienvenue dans votre ", heroTitle2: "bureau local.",
    heroSub: "Idéalement situé avec des espaces flexibles qui stimulent la productivité et la collaboration.",
    btnBook: "Réserver une salle", btnJoin: "Rejoindre",
    
    // Spaces
    spacesTitle: "Solutions d'Espaces", spacesSub: "Conçu pour vous concentrer et accomplir votre travail !",
    space1Title: "Espace Ouvert",
    space1Desc: "Nous disposons de 400 mètres carrés d'espace ouvert pour travailler. Nos membres bénéficient de bureaux individuels, d'Internet haut débit et de café gratuit. Maximisez vos efforts en travaillant dans notre espace ouvert.",
    space2Title: "Bureaux Privés",
    space2Desc: "Il est temps d'avoir votre propre espace ! Ne vous souciez plus des tâches administratives (loyer, électricité, eau, internet). Laissez-nous nous en occuper pour vous !",
    space3Title: "Salles de Réunion",
    space3Desc: "Parfait pour les formations, réunions d'équipe et hackathons ! Profitez d'écrans, tableaux blancs, café, wifi et chaises confortables prêts à l'emploi.",
    
    // Amenities
    amenitiesTitle: "Équipements Inclus", amenitiesSub: "Tout ce dont vous avez besoin est déjà là.",
    amenityWifi: "Internet Fibre Optique", amenityCoffee: "Boissons Gratuites", amenityAc: "Climatisation",
    amenityPrint: "Photocopie / Scanner", amenityScreen: "Matériel de Présentation", amenityFocus: "Salle de Concentration",
    amenityKitchen: "Cuisine", amenityTerrace: "Terrasse", amenityBreak: "Espace Détente",
    amenityCall: "Cabines Téléphoniques", amenityConf: "Salle de Conférence",

    // Pricing & Memberships
    pricingTitle: "Abonnements et Pass", pricingSub: "Choisissez un plan qui évolue avec vous.",
    pricingPasses: "Pass Courte Durée", pricingMonthly: "Abonnements Mensuels",
    featDedicated: "Poste de Travail Dédié", featOpen: "Espace de Travail Ouvert",
    featBooth: "h Cabine Téléphonique / jour", featMeeting: "h Salle de Réunion / sem.", featConf: "h Salle de Conférence",
    tierFallback: "Abonnement de niveau", mostPopular: "Le Plus Populaire",
  },
  ar: {
    navSpaces: "مساحاتنا", navAmenities: "المرافق", navPricing: "الأسعار", navLogin: "تسجيل الدخول",
    heroTitle1: "مرحباً بك في ", heroTitle2: "مكتبك المحلي.",
    heroSub: "يقع في مكان ملائم بين بومهل والزهراء على GP1 في ولاية بن عروس الجميلة، تونس. نحن نقدم مساحة مرنة تحفز الإنتاجية والتعاون.",
    btnBook: "احجز مساحة اجتماع", btnJoin: "انضم إلينا",
    
    // Spaces
    spacesTitle: "حلول مساحات العمل", spacesSub: "مصممة لتركيزك وإنجاز عملك!",
    space1Title: "مساحة مفتوحة",
    space1Desc: "لدينا 200 متر مربع من المساحات المفتوحة لتعمل فيها. يستفيد أعضاؤنا من مكاتب فردية وإنترنت عالي السرعة وقهوة مجانية. ضاعف جهودك من خلال العمل في مساحتنا المفتوحة.",
    space2Title: "مكاتب خاصة",
    space2Desc: "حان الوقت للحصول على مساحتك الخاصة! لا تقلق بشأن جميع المهام الإدارية لدفع الإيجار والكهرباء والماء والإنترنت. دعنا نعتني بهذا من أجلك!",
    space3Title: "قاعات اجتماعات",
    space3Desc: "مثالية للتدريب واجتماعات الفريق والهاكاثون! استفد من الشاشات والسبورات والقهوة والواي فاي والكراسي المريحة الجاهزة للاستخدام.",
    
    // Amenities
    amenitiesTitle: "المرافق المشمولة", amenitiesSub: "كل ما تحتاجه موجود هنا بالفعل.",
    amenityWifi: "إنترنت ألياف بصرية", amenityCoffee: "مشروبات مجانية", amenityAc: "تكييف هواء",
    amenityPrint: "تصوير / ماسح ضوئي", amenityScreen: "معدات عرض", amenityFocus: "غرفة تركيز",
    amenityKitchen: "مطبخ", amenityTerrace: "شرفة", amenityBreak: "منطقة استراحة",
    amenityCall: "كبائن هاتف", amenityConf: "قاعة مؤتمرات",

    // Pricing & Memberships
    pricingTitle: "العضويات والتصاريح", pricingSub: "اختر الخطة التي تناسبك.",
    pricingPasses: "تصاريح قصيرة المدى", pricingMonthly: "عضويات شهرية",
    featDedicated: "مساحة عمل مخصصة", featOpen: "مساحة عمل مفتوحة",
    featBooth: "س كابينة هاتف / يوم", featMeeting: "س قاعة اجتماعات / أسبوع", featConf: "س قاعة مؤتمرات",
    tierFallback: "عضوية بمستوى", mostPopular: "الأكثر شيوعاً",
  }
};

import { useLandingSettings } from '@/lib/use-landing-settings';
import { useBusinessConfig } from '@/lib/use-business-config';


function getSpaceIcon(iconName?: string) {
  switch (iconName) {
    case "briefcase":
      return <Briefcase className="w-7 h-7" />;
    case "monitor":
      return <MonitorPlay className="w-7 h-7" />;
    case "presentation":
      return <Presentation className="w-7 h-7" />;
    case "coffee":
      return <Coffee className="w-7 h-7" />;
    case "phone":
      return <PhoneCall className="w-7 h-7" />;
    case "sparkles":
      return <Target className="w-7 h-7" />;
    case "building":
      return <Briefcase className="w-7 h-7" />;
    case "users":
    default:
      return <Users className="w-7 h-7" />;
  }
}

export default function LandingPage() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [passCategory, setPassCategory] = useState<'passes' | 'memberships'>('passes');
  const [lang, setLang] = useState<'en' | 'fr' | 'ar'>('en');
  
  const { content: landingContent } = useLandingSettings();
  const { config: businessConfig } = useBusinessConfig();

  const t = translations[lang];
  const isRtl = lang === 'ar';

  const brandColorHsl = hexToHsl(landingContent.brandColor || '#2563eb');
  const activeLogoUrl = landingContent.logoUrl || businessConfig.business.logoUrl;

  // Override English text with user-customized landing content if present
  const activeHeroTitle1 = lang === 'en' && landingContent.heroTitle1 ? landingContent.heroTitle1 : t.heroTitle1;
  const activeHeroTitle2 = lang === 'en' && landingContent.heroTitle2 ? landingContent.heroTitle2 : t.heroTitle2;
  const activeHeroSub = lang === 'en' && landingContent.heroSub ? landingContent.heroSub : t.heroSub;
  const activeSpace1Title = lang === 'en' && landingContent.space1Title ? landingContent.space1Title : t.space1Title;
  const activeSpace1Desc = lang === 'en' && landingContent.space1Desc ? landingContent.space1Desc : t.space1Desc;
  const activeSpace2Title = lang === 'en' && landingContent.space2Title ? landingContent.space2Title : t.space2Title;
  const activeSpace2Desc = lang === 'en' && landingContent.space2Desc ? landingContent.space2Desc : t.space2Desc;
  const activeSpace3Title = lang === 'en' && landingContent.space3Title ? landingContent.space3Title : t.space3Title;
  const activeSpace3Desc = lang === 'en' && landingContent.space3Desc ? landingContent.space3Desc : t.space3Desc;


  // Resolved spaces list (dynamic array with backward compatibility)
  const displayedSpaces: { id: string; title: string; description: string; icon?: string }[] =
    landingContent.spaces && landingContent.spaces.length > 0
      ? landingContent.spaces
      : [
          {
            id: 'space_1',
            title: activeSpace1Title,
            description: activeSpace1Desc,
            icon: 'users',
          },
          {
            id: 'space_2',
            title: activeSpace2Title,
            description: activeSpace2Desc,
            icon: 'briefcase',
          },
          {
            id: 'space_3',
            title: activeSpace3Title,
            description: activeSpace3Desc,
            icon: 'monitor',
          },
        ];

  const firestore = useFirestore();
  const productsQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'saleableItems'), orderBy('price', 'asc')) : null, [firestore]);
  const { data: products, isLoading } = useCollection<Product>(productsQuery);

  const activePasses = products?.filter(p => p.isActive !== false && p.isPublic !== false) || [];

  const displayedPasses = activePasses.filter(p => {
      if (passCategory === 'passes') return ['Day Pass', 'Week Pass', 'Two Week Pass'].includes(p.type);
      return p.type === 'Month Pass';
  });

  const scrollToSection = (id: string) => {
    setIsMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const amenitiesList = [
      { icon: Wifi, title: t.amenityWifi },
      { icon: Coffee, title: t.amenityCoffee },
      { icon: Wind, title: t.amenityAc },
      { icon: Printer, title: t.amenityPrint },
      { icon: MonitorPlay, title: t.amenityScreen },
      { icon: Target, title: t.amenityFocus },
      { icon: Utensils, title: t.amenityKitchen },
      { icon: Sun, title: t.amenityTerrace },
      { icon: Sofa, title: t.amenityBreak },
      { icon: PhoneCall, title: t.amenityCall },
      { icon: Presentation, title: t.amenityConf }
  ];

  return (
    // Add dir="rtl" dynamically and scope --primary CSS variable exclusively to the landing page
    <div 
      className="min-h-screen bg-slate-50 font-body" 
      dir={isRtl ? 'rtl' : 'ltr'}
      style={{ '--primary': brandColorHsl } as React.CSSProperties}
    >
      <DynamicHead />
      
      {/* --- NAVBAR --- */}
      <nav className="fixed top-0 w-full z-50 bg-white/90 backdrop-blur-md border-b shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center gap-2 cursor-pointer" onClick={() => window.scrollTo(0,0)}>
              {activeLogoUrl ? (
                <img src={activeLogoUrl} alt={businessConfig.business.name} className="h-8 max-w-[160px] w-auto object-contain rounded" />
              ) : (
                <Logo />
              )}
              <span className={cn("font-black text-xl tracking-widest uppercase text-slate-900", isRtl ? "mr-2" : "ml-2")}>
                {businessConfig.business.name}
              </span>
            </div>
            
            <div className="hidden md:flex items-center space-x-8 rtl:space-x-reverse">
              <button onClick={() => scrollToSection('spaces')} className="text-sm font-bold text-slate-600 hover:text-primary transition-colors uppercase tracking-wider">{t.navSpaces}</button>
              <button onClick={() => scrollToSection('amenities')} className="text-sm font-bold text-slate-600 hover:text-primary transition-colors uppercase tracking-wider">{t.navAmenities}</button>
              <button onClick={() => scrollToSection('pricing')} className="text-sm font-bold text-slate-600 hover:text-primary transition-colors uppercase tracking-wider">{t.navPricing}</button>
              
              <div className={cn("flex items-center space-x-3 rtl:space-x-reverse border-slate-200", isRtl ? "border-r pr-6" : "border-l pl-6")}>
                <Link href="/login"><Button variant="ghost" className="font-bold">{t.navLogin}</Button></Link>
                <Link href="/book"><Button className="font-bold shadow-md">{t.btnBook}</Button></Link>
                
                {/* Language Switcher */}
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon"><Globe className="w-5 h-5 text-slate-600" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => setLang('en')} className="font-bold">🇬🇧 English</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setLang('fr')} className="font-bold">🇫🇷 Français</DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setLang('ar')} className="font-bold">🇹🇳 العربية</DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>

            <div className="md:hidden flex items-center gap-2">
              {/* Mobile Language Switcher */}
              <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon"><Globe className="w-5 h-5 text-slate-600" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setLang('en')} className="font-bold">English</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setLang('fr')} className="font-bold">Français</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setLang('ar')} className="font-bold">العربية</DropdownMenuItem>
                  </DropdownMenuContent>
              </DropdownMenu>
              <button onClick={() => setIsMenuOpen(!isMenuOpen)} className="text-slate-600">
                {isMenuOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
              </button>
            </div>
          </div>
        </div>

        {isMenuOpen && (
          <div className="md:hidden bg-white border-b px-4 pt-2 pb-6 space-y-4 shadow-lg absolute w-full">
            <button onClick={() => scrollToSection('spaces')} className="block w-full text-left font-bold text-slate-600 py-2">{t.navSpaces}</button>
            <button onClick={() => scrollToSection('amenities')} className="block w-full text-left font-bold text-slate-600 py-2">{t.navAmenities}</button>
            <button onClick={() => scrollToSection('pricing')} className="block w-full text-left font-bold text-slate-600 py-2">{t.navPricing}</button>
            <div className="flex flex-col gap-2 pt-4 border-t">
              <Link href="/login"><Button variant="outline" className="w-full">{t.navLogin}</Button></Link>
              <Link href="/book"><Button className="w-full">{t.btnBook}</Button></Link>
            </div>
          </div>
        )}
      </nav>

      {/* --- HERO SECTION --- */}
      <section className="relative pt-24 pb-32 lg:pt-36 lg:pb-40 overflow-hidden flex items-center bg-slate-900 min-h-[90vh]">
        <div className="absolute inset-0 z-0">
            <div className="absolute inset-0 bg-[url('https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&q=80')] bg-cover bg-center opacity-40"></div>
            <div className="absolute inset-0 bg-gradient-to-r from-slate-950 via-slate-900/80 to-transparent"></div>
        </div>

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <div className="max-w-2xl">
            <h1 className="text-5xl md:text-7xl font-black text-white leading-[1.1] mb-6 tracking-tight">
              {activeHeroTitle1} <span className="text-primary">{activeHeroTitle2}</span>
            </h1>
            <p className="text-lg md:text-xl text-slate-300 mb-10 leading-relaxed font-medium">
              {activeHeroSub}
            </p>
            <div className="flex flex-col sm:flex-row gap-4 mb-10">
              <Button size="lg" className="h-14 px-8 text-lg font-bold shadow-xl w-full sm:w-auto" onClick={() => scrollToSection('pricing')}>
                 {t.btnJoin}
              </Button>
              <Link href="/book">
                <Button size="lg" variant="outline" className="h-14 px-8 text-lg font-bold bg-white/10 text-white border-white/20 hover:bg-white/20 w-full sm:w-auto">
                  <Calendar className={cn("h-5 w-5", isRtl ? "ml-2" : "mr-2")} /> {t.btnBook}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* --- OUR SPACES --- */}
      <section id="spaces" className="py-24 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16 max-w-3xl mx-auto">
            <h2 className="text-3xl md:text-5xl font-black text-slate-900 mb-6 tracking-tight">{t.spacesTitle}</h2>
            <p className="text-lg text-slate-500 font-medium">{t.spacesSub}</p>
          </div>
          <div className={cn(
            "grid grid-cols-1 gap-8",
            displayedSpaces.length === 1 ? "max-w-md mx-auto" :
            displayedSpaces.length === 2 ? "md:grid-cols-2 max-w-4xl mx-auto" :
            displayedSpaces.length === 4 ? "md:grid-cols-2 lg:grid-cols-4" :
            "md:grid-cols-3"
          )}>
            {displayedSpaces.map((space) => (
              <Card key={space.id} className="border-0 shadow-lg bg-slate-50 hover:-translate-y-1 transition-transform duration-300 flex flex-col justify-between">
                <CardContent className="p-8">
                  <div className="w-14 h-14 bg-primary/10 rounded-2xl flex items-center justify-center text-primary mb-6">
                    {getSpaceIcon(space.icon)}
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mb-3">{space.title}</h3>
                  <p className="text-slate-500 font-medium leading-relaxed">
                    {space.description}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* --- AMENITIES SECTION --- */}
      <section id="amenities" className="py-24 bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-black mb-6 tracking-tight">{t.amenitiesTitle}</h2>
            <p className="text-lg text-slate-400 font-medium">{t.amenitiesSub}</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-8">
            {amenitiesList.map((f, i) => (
              <div key={i} className="flex flex-col items-center text-center">
                <div className="w-16 h-16 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center text-primary mb-4 transition-transform hover:scale-110">
                  <f.icon className="w-8 h-8" />
                </div>
                <h3 className="text-sm font-bold tracking-wide">{f.title}</h3>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --- CMS DRIVEN PRICING --- */}
      <section id="pricing" className="py-24 bg-slate-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-16">
            <h2 className="text-3xl md:text-5xl font-black text-slate-900 mb-6 tracking-tight">{t.pricingTitle}</h2>
            <p className="text-lg text-slate-500 font-medium mb-8">{t.pricingSub}</p>
            <div className="inline-flex bg-slate-200 p-1 rounded-xl">
              <button onClick={() => setPassCategory('passes')} className={cn("px-6 py-2.5 rounded-lg text-sm font-bold transition-all", passCategory === 'passes' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>{t.pricingPasses}</button>
              <button onClick={() => setPassCategory('memberships')} className={cn("px-6 py-2.5 rounded-lg text-sm font-bold transition-all", passCategory === 'memberships' ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700")}>{t.pricingMonthly}</button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch max-w-6xl mx-auto">
            {isLoading && (
               <div className="col-span-full flex flex-col items-center justify-center py-12">
                   <Loader2 className="w-10 h-10 animate-spin text-primary mb-4" />
                   <p className="text-slate-500 font-medium animate-pulse">Loading live rates...</p>
               </div>
            )}
            
            {!isLoading && displayedPasses.length === 0 && (
                <div className="col-span-full text-center text-slate-500 py-8 font-medium">
                    No active options available in this category.
                </div>
            )}

            {!isLoading && displayedPasses.map((plan) => {
              const isPopular = plan.level === 'Pro' || plan.type === 'Month Pass';
              
              // Map features with translations
              const generatedFeatures = [
                  plan.hasWorkstation ? t.featDedicated : t.featOpen,
                  plan.includedBoothHoursPerDay ? `${plan.includedBoothHoursPerDay}${t.featBooth}` : null,
                  plan.includedMeetingRoomHoursPerWeek ? `${plan.includedMeetingRoomHoursPerWeek}${t.featMeeting}` : null,
                  plan.includedConferenceRoomHoursPerPass ? `${plan.includedConferenceRoomHoursPerPass}${t.featConf}` : null
              ];
              
              const allFeatures = [...(plan.customFeatures || []), ...generatedFeatures].filter(Boolean) as string[];

              return (
                  <Card key={plan.id} className={cn("relative overflow-hidden transition-transform flex flex-col h-full text-left", isPopular ? "border-primary shadow-2xl scale-105 z-10" : "border-slate-200 shadow-lg")}>
                    {isPopular && <div className="bg-primary text-white text-xs font-black uppercase tracking-widest text-center py-2 shrink-0">{t.mostPopular}</div>}
                    <CardContent className="p-8 flex flex-col flex-1">
                      <h3 className="text-2xl font-bold text-slate-900 mb-2">{plan.name}</h3>
                      <p className="text-sm text-slate-500 font-medium mb-6 min-h-[40px]">
                          {plan.description || `${plan.level} ${t.tierFallback}`}
                      </p>
                      <div className="flex items-baseline mb-8">
                        <span className="text-5xl font-black text-slate-900">{plan.price}</span>
                        <span className={cn("text-slate-500 font-bold uppercase", isRtl ? "mr-2" : "ml-2")}>TND</span>
                      </div>
                      
                      <ul className="space-y-4 mb-8 flex-1">
                        {allFeatures.map((feature, idx) => (
                          <li key={idx} className="flex items-start">
                            <CheckCircle className={cn("h-5 w-5 text-primary shrink-0", isRtl ? "ml-3" : "mr-3")} />
                            <span className="text-slate-700 font-medium">{feature}</span>
                          </li>
                        ))}
                      </ul>
                      
                      <Link href={`/signup?productId=${plan.id}`} className="mt-auto block">
                          <Button className="w-full h-12 text-base font-bold" variant={isPopular ? "default" : "outline"}>
                            {t.btnJoin} {plan.name}
                          </Button>
                      </Link>
                    </CardContent>
                  </Card>
              )
            })}
          </div>
        </div>
      </section>

      {/* --- FOOTER --- */}
      <footer className="bg-slate-950 text-slate-400 py-16 text-left">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-12 mb-12 border-b border-slate-800 pb-12">
            <div className="md:col-span-1">
              <div className="flex items-center gap-2 mb-6">
                {activeLogoUrl ? (
                  <img src={activeLogoUrl} alt={businessConfig.business.name} className="h-8 max-w-[160px] w-auto object-contain rounded bg-white/10 p-1" />
                ) : (
                  <Logo />
                )}
                <span className={cn("font-black text-xl tracking-widest uppercase text-white", isRtl ? "mr-2" : "ml-2")}>
                  {businessConfig.business.name}
                </span>
              </div>
              <p className="text-sm font-medium leading-relaxed mb-6">{businessConfig.business.tagline}</p>
              <div className="flex space-x-4 rtl:space-x-reverse">
                {landingContent.socialFacebook && (
                  <a href={landingContent.socialFacebook} target="_blank" rel="noopener noreferrer" aria-label="Facebook">
                    <Facebook className="h-5 w-5 hover:text-primary cursor-pointer transition-colors" />
                  </a>
                )}
                {landingContent.socialInstagram && (
                  <a href={landingContent.socialInstagram} target="_blank" rel="noopener noreferrer" aria-label="Instagram">
                    <Instagram className="h-5 w-5 hover:text-primary cursor-pointer transition-colors" />
                  </a>
                )}
                {landingContent.socialLinkedin && (
                  <a href={landingContent.socialLinkedin} target="_blank" rel="noopener noreferrer" aria-label="LinkedIn">
                    <Linkedin className="h-5 w-5 hover:text-primary cursor-pointer transition-colors" />
                  </a>
                )}
              </div>
            </div>
            
            <div>
              <h3 className="text-white font-bold uppercase tracking-wider mb-6">Company</h3>
              <ul className="space-y-3 text-sm font-medium">
                <li><button onClick={() => scrollToSection('spaces')} className="hover:text-white transition-colors">{t.navSpaces}</button></li>
                <li><button onClick={() => scrollToSection('pricing')} className="hover:text-white transition-colors">{t.navPricing}</button></li>
                <li><Link href="/book" className="hover:text-white transition-colors">{t.btnBook}</Link></li>
                <li><Link href="/login" className="hover:text-white transition-colors">{t.navLogin}</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-white font-bold uppercase tracking-wider mb-6">Contact</h3>
              <ul className="space-y-4 text-sm font-medium">
                <li className="flex items-start">
                    <MapPin className={cn("w-5 h-5 text-primary shrink-0", isRtl ? "ml-3" : "mr-3")}/> 
                    <span>{businessConfig.business.address}</span>
                </li>
                {businessConfig.business.phone && (
                  <li className="flex items-center">
                    <Phone className={cn("w-4 h-4 text-primary shrink-0", isRtl ? "ml-3" : "mr-3")}/> 
                    <a href={`tel:${businessConfig.business.phone}`} className="hover:text-white">{businessConfig.business.phone}</a>
                  </li>
                )}
                {businessConfig.business.email && (
                  <li className="flex items-center">
                    <Mail className={cn("w-4 h-4 text-primary shrink-0", isRtl ? "ml-3" : "mr-3")}/> 
                    <a href={`mailto:${businessConfig.business.email}`} className="hover:text-white">{businessConfig.business.email}</a>
                  </li>
                )}
              </ul>
            </div>

            <div>
              <h3 className="text-white font-bold uppercase tracking-wider mb-6">Newsletter</h3>
              <p className="text-sm font-medium mb-4">Subscribe for community updates and offers.</p>
              <div className="flex gap-2">
                <Input placeholder="Email address" className="bg-slate-900 border-slate-800 text-white" />
                <Button>Subscribe</Button>
              </div>
            </div>
          </div>
          <div className="flex flex-col md:flex-row justify-between items-center text-xs font-medium">
            <p>© {new Date().getFullYear()} {businessConfig.business.legalName || businessConfig.business.name}. All rights reserved.</p>
            <div className="flex space-x-6 rtl:space-x-reverse mt-4 md:mt-0">
              <span className="hover:text-white cursor-pointer">Privacy Policy</span>
              <span className="hover:text-white cursor-pointer">Terms of Service</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}