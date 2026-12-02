'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Card, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  BookOpen,
  ArrowRight,
  MapPin,
  Users,
  Briefcase,
  CheckCircle,
  Phone,
  Mail,
  Facebook,
  Instagram,
  Linkedin,
  Menu,
  X,
  Loader2,
  MonitorPlay,
  Presentation,
  Target,
  Globe,
  GraduationCap,
  Award,
  Clock,
  MessageSquare,
  Calendar,
  Sparkles,
  Coffee,
  Building2,
  ExternalLink,
} from 'lucide-react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { firebaseConfig } from '@/firebase/config';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Course, Product } from '@/lib/types';
import { cn, hexToHsl } from '@/lib/utils';
import { formatMoney } from '@/lib/app-config';
import { Logo } from '@/components/logo';
import { DynamicHead } from '@/components/dynamic-head';
import {
  DEFAULT_LANDING_CONTENT,
  DEFAULT_SPACES,
  useLandingSettings,
  type FeatureIconName,
} from '@/lib/use-landing-settings';
import { useBusinessSettings } from '@/lib/use-business-settings';

interface SampleOffer {
  id: string;
  badge: string;
  meta: string;
  title: string;
  description: string;
  price: number;
  details: string[];
}

const translations = {
  en: {
    navPrograms: 'Programs',
    navFeatures: 'Experience',
    navCourses: 'Courses & Fees',
    navLogin: 'Sign In',
    navLoginFull: 'Student & Staff Portal',
    btnEnroll: 'Enroll Now',
    heroTitle1: DEFAULT_LANDING_CONTENT.heroTitle1,
    heroTitle2: DEFAULT_LANDING_CONTENT.heroTitle2,
    heroSub: DEFAULT_LANDING_CONTENT.heroSub,
    heroPrimaryCta: 'Start Your Placement',
    heroSecondaryCta: 'Explore Courses',
    heroStats: [
      { id: 'stat_1', title: 'A1 – C2', subtitle: 'Guided levels' },
      { id: 'stat_2', title: 'Group & 1-on-1', subtitle: 'Custom durations' },
      { id: 'stat_3', title: 'Live Portal', subtitle: 'Attendance & tasks' },
    ],
    heroImageAlt:
      'Adult learners and an instructor smiling warmly around an oak study table in a sunlit English studio',
    heroCardTitle: 'Friendly placement & real conversation',
    heroCardSub: 'Find the right cohort or coaching pace in minutes',
    heroCardBadge: 'Small Groups',
    programsEyebrow: 'Thoughtful Pathways',
    programsTitle: 'Learning programs shaped around your life',
    programsSub:
      'Choose an energized small-group cohort with fixed dates, or tailor individual coaching sessions to your career, study, or travel goals.',
    programCta: 'See schedules & plans',
    featuresEyebrow: 'Inside the Studio',
    featuresTitle: 'Warm teaching paired with clear progress tracking',
    featuresSub:
      'Every enrollment includes transparent attendance logs, dedicated teacher feedback, and organized study notes inside your portal.',
    coachingImageAlt:
      'Instructor and learner in an inviting 1-on-1 English coaching session beside a sunlit window',
    journeyTitle: 'How getting started works',
    journeySteps: [
      {
        id: 'step_1',
        num: '01',
        title: 'Quick level placement',
        desc: 'Share your current comfort with reading, listening, and speaking so we place you thoughtfully.',
      },
      {
        id: 'step_2',
        num: '02',
        title: 'Cohort or custom 1-on-1 track',
        desc: 'Pick upcoming cohort start dates or set flexible coaching hours and course duration.',
      },
      {
        id: 'step_3',
        num: '03',
        title: 'Track sessions, notes & milestones',
        desc: 'Follow your days attended, teacher assignments, and tuition receipts in one calm portal.',
      },
    ],
    featuresItems: [
      {
        id: 'feat_1',
        icon: 'graduation' as FeatureIconName,
        title: 'CEFR & Custom Proficiency Tracks',
        desc: 'Clear progression from beginner foundations (A1) to fluent executive proficiency (C2).',
      },
      {
        id: 'feat_2',
        icon: 'clock' as FeatureIconName,
        title: 'Flexible Course & Coaching Lengths',
        desc: 'Run 4-week sprints, full-term cohorts, or bespoke individual coaching packages.',
      },
      {
        id: 'feat_3',
        icon: 'check' as FeatureIconName,
        title: 'Session-by-Session Attendance',
        desc: 'Live class registers track every session attended and remaining course days.',
      },
      {
        id: 'feat_4',
        icon: 'message' as FeatureIconName,
        title: 'Attentive Speaking Practice',
        desc: 'Small classes give every learner space to speak naturally and receive warm guidance.',
      },
      {
        id: 'feat_5',
        icon: 'book' as FeatureIconName,
        title: 'Curated Study Assignments',
        desc: 'Teachers share readings, prompts, and timely feedback directly to student portals.',
      },
      {
        id: 'feat_6',
        icon: 'award' as FeatureIconName,
        title: 'Milestones & Completion Records',
        desc: 'Verified hours completed and level readiness summaries ready whenever needed.',
      },
    ],
    coursesEyebrow: 'Enrollment & Tuition',
    coursesTitle: 'Open classes & tuition plans',
    coursesSub:
      'Step into an upcoming group class with defined start dates, or reserve a personalized 1-on-1 coaching bundle.',
    tabGroup: 'Group Classes',
    tabCoaching: '1-on-1 Coaching & Packages',
    sessionsLabel: 'sessions',
    minsLabel: 'min / session',
    startLabel: 'Starts',
    endsLabel: 'Ends',
    instructorLabel: 'Instructor',
    enrollCta: 'Reserve Your Place',
    noCourses: 'No open courses published yet. Sign up or contact us for level placement.',
    sampleBadge: 'Curriculum Preview',
    sampleNote: 'Showing starter curriculum formats — live courses published in Admin appear here automatically.',
    sampleGroupOffers: [
      {
        id: 'sample-g-1',
        badge: 'B1 · Intermediate',
        meta: 'Upcoming Cohort',
        title: 'Everyday Fluency & Conversation Studio',
        description:
          'Interactive speaking circles, natural idioms, and pronunciation tuning in a relaxed small-group table setting.',
        price: 185,
        details: ['12 sessions · 90 min / session', 'Max 10 learners per group', 'Weekly feedback & portal notes'],
      },
      {
        id: 'sample-g-2',
        badge: 'B2 – C1 · Professional',
        meta: 'Evening Schedule',
        title: 'Workplace & Global Communication',
        description:
          'Practical fluency for meetings, presentations, cross-cultural collaboration, and crisp written correspondence.',
        price: 220,
        details: ['16 sessions · 90 min / session', 'Includes role-play workshops', 'Guided assignments included'],
      },
      {
        id: 'sample-g-3',
        badge: 'A2 · Foundation',
        meta: 'Morning & Weekend',
        title: 'Confident English Foundations',
        description:
          'Build warm everyday listening comprehension, practical grammar patterns, and comfortable conversational rhythm.',
        price: 165,
        details: ['12 sessions · 75 min / session', 'Supportive bilingual-friendly pace', 'Attendance & progress tracking'],
      },
    ] as SampleOffer[],
    sampleCoachingOffers: [
      {
        id: 'sample-c-1',
        badge: '1-on-1 Coaching',
        meta: 'Custom Schedule',
        title: 'Starter Coaching Sprint (6 Sessions)',
        description:
          'Focused individual coaching tailored to interview prep, travel confidence, or refreshing spoken fluency quickly.',
        price: 190,
        details: ['6 private sessions · 60 min / session', 'Flexible booking window', 'Personalized homework plan'],
      },
      {
        id: 'sample-c-2',
        badge: '1-on-1 Coaching',
        meta: 'Most Popular',
        title: 'Executive & Fluency Intensive (12 Sessions)',
        description:
          'Deep one-on-one mentoring with custom industry vocabulary, presentation rehearsal, and continuous progress reviews.',
        price: 340,
        details: ['12 private sessions · 60 min / session', 'Dedicated instructor match', 'Full portal tracking & notes'],
      },
      {
        id: 'sample-c-3',
        badge: 'Exam Prep',
        meta: 'IELTS / TOEFL',
        title: 'Exam Readiness & Mock Interviews',
        description:
          'Targeted band-score strategies, timed writing feedback, and simulated speaking evaluations with an experienced coach.',
        price: 260,
        details: ['8 coaching sessions · 75 min / session', 'Diagnostic placement included', 'Detailed rubric feedback'],
      },
    ] as SampleOffer[],
    ctaTitle: 'Not sure which English level fits best?',
    ctaSub:
      'Create your student profile in a couple of minutes for a warm placement conversation, or sign in to check your class schedule.',
    ctaPrimary: 'Start Free Placement',
    ctaSecondary: 'Student & Teacher Login',
    footerQuickLinks: 'Quick Links',
    footerContact: 'Visit & Contact',
    footerPortal: 'Portal Sign In',
    footerMapsLabel: 'View on Google Maps',
  },
  fr: {
    navPrograms: 'Programmes',
    navFeatures: 'Expérience',
    navCourses: 'Cours & Tarifs',
    navLogin: 'Connexion',
    navLoginFull: 'Espace Étudiant & Staff',
    btnEnroll: "S'inscrire",
    heroTitle1: "Maîtrisez l'anglais à ",
    heroTitle2: 'votre rythme.',
    heroSub:
      'Cours en petits groupes axés sur la conversation réelle, coaching individuel modulable et suivi clair de votre progression.',
    heroPrimaryCta: 'Démarrer votre inscription',
    heroSecondaryCta: 'Voir les cours',
    heroStats: [
      { id: 'stat_1', title: 'A1 – C2', subtitle: 'Niveaux guidés' },
      { id: 'stat_2', title: 'Groupe & 1-to-1', subtitle: 'Durée sur mesure' },
      { id: 'stat_3', title: 'Portail en ligne', subtitle: 'Présences & devoirs' },
    ],
    heroImageAlt:
      "Étudiants adultes et enseignant souriant autour d'une table en chêne dans un studio lumineux",
    heroCardTitle: 'Test de niveau convivial & conversation réelle',
    heroCardSub: 'Trouvez le groupe ou le rythme idéal en quelques minutes',
    heroCardBadge: 'Petits Groupes',
    programsEyebrow: 'Parcours sur mesure',
    programsTitle: 'Des programmes pensés pour votre rythme de vie',
    programsSub:
      'Rejoignez un petit groupe aux dates définies ou configurez un coaching individuel adapté à vos objectifs professionnels.',
    programCta: 'Voir les horaires & tarifs',
    featuresEyebrow: "L'expérience du centre",
    featuresTitle: 'Un accompagnement humain allié à un suivi rigoureux',
    featuresSub:
      'Chaque inscription inclut le suivi des séances, les retours personnalisés du professeur et vos devoirs dans votre espace.',
    coachingImageAlt:
      "Professeur et apprenant lors d'une séance de coaching individuel près d'une fenêtre ensoleillée",
    journeyTitle: 'Comment démarrer simplement',
    journeySteps: [
      {
        id: 'step_1',
        num: '01',
        title: 'Évaluation rapide du niveau',
        desc: 'Indiquez votre aisance actuelle afin de vous orienter vers le parcours idéal.',
      },
      {
        id: 'step_2',
        num: '02',
        title: 'Groupe ou coaching 1-to-1',
        desc: 'Choisissez une session de groupe datée ou une durée de coaching personnalisée.',
      },
      {
        id: 'step_3',
        num: '03',
        title: 'Suivi des présences & devoirs',
        desc: 'Consultez vos séances suivies, consignes et reçus depuis votre portail.',
      },
    ],
    featuresItems: [
      {
        id: 'feat_1',
        icon: 'graduation' as FeatureIconName,
        title: 'Parcours CECRL & sur mesure',
        desc: 'Une progression structurée du niveau débutant (A1) à la maîtrise avancée (C2).',
      },
      {
        id: 'feat_2',
        icon: 'clock' as FeatureIconName,
        title: 'Durées flexibles de cours',
        desc: 'Stages intensifs de 4 semaines, sessions trimestrielles ou packs individuels.',
      },
      {
        id: 'feat_3',
        icon: 'check' as FeatureIconName,
        title: 'Suivi séance par séance',
        desc: 'Feuilles de présence actualisées et suivi précis des heures effectuées.',
      },
      {
        id: 'feat_4',
        icon: 'message' as FeatureIconName,
        title: 'Pratique orale bienveillante',
        desc: 'De petits effectifs pour prendre la parole sans appréhension.',
      },
      {
        id: 'feat_5',
        icon: 'book' as FeatureIconName,
        title: 'Ressources & devoirs ciblés',
        desc: 'Exercices partagés et corrections détaillées sur votre portail étudiant.',
      },
      {
        id: 'feat_6',
        icon: 'award' as FeatureIconName,
        title: 'Bilans & attestations',
        desc: "Récapitulatifs d'assiduité et validation des acquis à chaque étape.",
      },
    ],
    coursesEyebrow: 'Inscriptions & Tarifs',
    coursesTitle: 'Cours ouverts & formules de coaching',
    coursesSub: 'Rejoignez un groupe avec calendrier fixe ou réservez un forfait individuel.',
    tabGroup: 'Cours en Groupe',
    tabCoaching: 'Coaching 1-to-1 & Formules',
    sessionsLabel: 'séances',
    minsLabel: 'min / séance',
    startLabel: 'Début',
    endsLabel: 'Fin',
    instructorLabel: 'Professeur',
    enrollCta: 'Réserver une place',
    noCourses: 'Aucun cours publié pour le moment. Inscrivez-vous ou contactez-nous pour un test de niveau.',
    sampleBadge: 'Aperçu du programme',
    sampleNote: 'Exemples de formules — vos cours publiés dans Admin apparaissent ici automatiquement.',
    sampleGroupOffers: [
      {
        id: 'sample-g-1',
        badge: 'B1 · Intermédiaire',
        meta: 'Prochaine session',
        title: 'Atelier Fluidité & Conversation',
        description:
          'Cercles de discussion vivants, expressions naturelles et prononciation en petit groupe chaleureux.',
        price: 185,
        details: ['12 séances · 90 min / séance', 'Maximum 10 participants', 'Retours hebdomadaires inclus'],
      },
      {
        id: 'sample-g-2',
        badge: 'B2 – C1 · Professionnel',
        meta: 'Horaires du soir',
        title: 'Anglais Professionnel & Réunions',
        description:
          'Gagnez en aisance pour vos présentations, échanges internationaux et courriers professionnels.',
        price: 220,
        details: ['16 séances · 90 min / séance', 'Mises en situation réelles', 'Exercices guidés sur portail'],
      },
      {
        id: 'sample-g-3',
        badge: 'A2 · Fondamentaux',
        meta: 'Matin & Week-end',
        title: 'Bases Solides au Quotidien',
        description:
          'Renforcez votre compréhension orale et les structures essentielles dans une ambiance détendue.',
        price: 165,
        details: ['12 séances · 75 min / séance', 'Rythme progressif rassurant', 'Suivi de présence intégré'],
      },
    ] as SampleOffer[],
    sampleCoachingOffers: [
      {
        id: 'sample-c-1',
        badge: 'Coaching 1-to-1',
        meta: 'Horaire flexible',
        title: 'Sprint Coaching (6 Séances)',
        description:
          'Accompagnement ciblé pour préparer un entretien, un déplacement ou relancer votre expression orale.',
        price: 190,
        details: ['6 séances privées · 60 min', 'Planification libre', 'Plan de travail personnalisé'],
      },
      {
        id: 'sample-c-2',
        badge: 'Coaching 1-to-1',
        meta: 'Le plus choisi',
        title: 'Parcours Intensif (12 Séances)',
        description:
          'Suivi individuel approfondi avec vocabulaire métier, simulations et bilans réguliers.',
        price: 340,
        details: ['12 séances privées · 60 min', 'Professeur dédié', 'Notes et devoirs sur portail'],
      },
      {
        id: 'sample-c-3',
        badge: 'Examens',
        meta: 'IELTS / TOEFL',
        title: 'Préparation Examens & Oraux',
        description:
          'Stratégies de score, corrections rédigées et simulations d’entretien avec retour détaillé.',
        price: 260,
        details: ['8 séances · 75 min / séance', 'Diagnostic initial inclus', 'Évaluation selon barème officiel'],
      },
    ] as SampleOffer[],
    ctaTitle: 'Vous hésitez sur votre niveau actuel ?',
    ctaSub:
      'Créez votre profil étudiant en deux minutes pour planifier votre évaluation ou accédez à votre espace personnel.',
    ctaPrimary: "Démarrer l'inscription",
    ctaSecondary: 'Accès Portail',
    footerQuickLinks: 'Liens Rapides',
    footerContact: 'Adresse & Contact',
    footerPortal: 'Connexion Portail',
    footerMapsLabel: 'Voir sur Google Maps',
  },
  es: {
    navPrograms: 'Programas',
    navFeatures: 'Experiencia',
    navCourses: 'Cursos y Tarifas',
    navLogin: 'Ingresar',
    navLoginFull: 'Portal Estudiantes y Staff',
    btnEnroll: 'Inscribirse',
    heroTitle1: 'Domina el inglés a ',
    heroTitle2: 'tu propio ritmo.',
    heroSub:
      'Clases en grupos pequeños centradas en conversación real, coaching 1 a 1 flexible y seguimiento claro de cada avance.',
    heroPrimaryCta: 'Comenzar nivelación',
    heroSecondaryCta: 'Ver cursos',
    heroStats: [
      { id: 'stat_1', title: 'A1 – C2', subtitle: 'Niveles claros' },
      { id: 'stat_2', title: 'Grupo y 1-a-1', subtitle: 'Duración flexible' },
      { id: 'stat_3', title: 'Portal en vivo', subtitle: 'Asistencia y tareas' },
    ],
    heroImageAlt:
      'Estudiantes adultos y docente conversando sonrientes alrededor de una mesa de madera iluminada',
    heroCardTitle: 'Nivelación amigable y práctica real',
    heroCardSub: 'Encuentra tu grupo o ritmo de coaching ideal en minutos',
    heroCardBadge: 'Grupos Reducidos',
    programsEyebrow: 'Rutas de Aprendizaje',
    programsTitle: 'Programas diseñados para tu rutina',
    programsSub:
      'Elige una cohorte grupal con fechas definidas o personaliza sesiones 1 a 1 según tu trabajo, estudios o viajes.',
    programCta: 'Ver horarios y planes',
    featuresEyebrow: 'Dentro del Centro',
    featuresTitle: 'Enseñanza cercana con seguimiento real',
    featuresSub:
      'Cada matrícula incluye registro diario de asistencia, retroalimentación docente y actividades organizadas en tu portal.',
    coachingImageAlt:
      'Docente y estudiante en una sesión de coaching personalizado junto a una ventana luminosa',
    journeyTitle: 'Cómo empezar en tres pasos',
    journeySteps: [
      {
        id: 'step_1',
        num: '01',
        title: 'Conversación de nivelación',
        desc: 'Conocemos tus metas y soltura actual para ubicarte en el grupo o plan adecuado.',
      },
      {
        id: 'step_2',
        num: '02',
        title: 'Grupo o plan 1 a 1 flexible',
        desc: 'Escoge cursos con fechas fijas o define la duración de tu coaching individual.',
      },
      {
        id: 'step_3',
        num: '03',
        title: 'Asistencia, tareas y progreso',
        desc: 'Consulta tus días asistidos, guías y recibos desde un portal simple.',
      },
    ],
    featuresItems: [
      {
        id: 'feat_1',
        icon: 'graduation' as FeatureIconName,
        title: 'Niveles MCER y rutas propias',
        desc: 'Avance ordenado desde bases iniciales (A1) hasta fluidez ejecutiva (C2).',
      },
      {
        id: 'feat_2',
        icon: 'clock' as FeatureIconName,
        title: 'Duración adaptable de cursos',
        desc: 'Módulos intensivos, ciclos completos o paquetes individuales a tu ritmo.',
      },
      {
        id: 'feat_3',
        icon: 'check' as FeatureIconName,
        title: 'Control sesión por sesión',
        desc: 'Registro claro de clases asistidas y sesiones disponibles.',
      },
      {
        id: 'feat_4',
        icon: 'message' as FeatureIconName,
        title: 'Práctica oral sin presión',
        desc: 'Grupos pequeños pensados para que todos hablen y ganen confianza.',
      },
      {
        id: 'feat_5',
        icon: 'book' as FeatureIconName,
        title: 'Materiales y tareas guiadas',
        desc: 'Lecturas y actividades publicadas por tu docente directo al portal.',
      },
      {
        id: 'feat_6',
        icon: 'award' as FeatureIconName,
        title: 'Metas y constancias',
        desc: 'Resumen de horas completadas y logros listos cuando los necesites.',
      },
    ],
    coursesEyebrow: 'Matrícula y Planes',
    coursesTitle: 'Cursos abiertos y planes de estudio',
    coursesSub: 'Inscríbete en una cohorte próxima o reserva un paquete individual de coaching.',
    tabGroup: 'Clases Grupales',
    tabCoaching: 'Coaching 1-a-1 y Paquetes',
    sessionsLabel: 'sesiones',
    minsLabel: 'min / sesión',
    startLabel: 'Inicio',
    endsLabel: 'Fin',
    instructorLabel: 'Docente',
    enrollCta: 'Reservar cupo',
    noCourses: 'Aún no hay cursos publicados. Regístrate o contáctanos para agendar tu nivelación.',
    sampleBadge: 'Vista de ejemplo',
    sampleNote: 'Planes iniciales de muestra — los cursos publicados en Admin aparecen aquí automáticamente.',
    sampleGroupOffers: [
      {
        id: 'sample-g-1',
        badge: 'B1 · Intermedio',
        meta: 'Próximo ciclo',
        title: 'Fluidez y Conversación Cotidiana',
        description:
          'Dinámicas reales de conversación, pronunciación natural y vocabulario útil en mesa pequeña.',
        price: 185,
        details: ['12 sesiones · 90 min / sesión', 'Máximo 10 estudiantes', 'Feedback semanal en portal'],
      },
      {
        id: 'sample-g-2',
        badge: 'B2 – C1 · Profesional',
        meta: 'Horario vespertino',
        title: 'Inglés Laboral y Presentaciones',
        description:
          'Comunica con claridad en reuniones, presentaciones y correos con equipos internacionales.',
        price: 220,
        details: ['16 sesiones · 90 min / sesión', 'Talleres prácticos reales', 'Actividades guiadas incluidas'],
      },
      {
        id: 'sample-g-3',
        badge: 'A2 · Fundamentos',
        meta: 'Mañanas y Sábados',
        title: 'Bases Firmes para el Día a Día',
        description:
          'Fortalece comprensión auditiva y estructuras prácticas en un ambiente cercano y paciente.',
        price: 165,
        details: ['12 sesiones · 75 min / sesión', 'Ritmo claro paso a paso', 'Seguimiento de asistencia'],
      },
    ] as SampleOffer[],
    sampleCoachingOffers: [
      {
        id: 'sample-c-1',
        badge: 'Coaching 1-a-1',
        meta: 'Horario libre',
        title: 'Plan Impulso Inicial (6 Sesiones)',
        description:
          'Sesiones privadas enfocadas en entrevistas, viajes o reactivar tu inglés hablado en pocas semanas.',
        price: 190,
        details: ['6 sesiones privadas · 60 min', 'Agenda adaptable', 'Práctica asignada a medida'],
      },
      {
        id: 'sample-c-2',
        badge: 'Coaching 1-a-1',
        meta: 'Más elegido',
        title: 'Mentoría Ejecutiva (12 Sesiones)',
        description:
          'Acompañamiento continuo con vocabulario de tu sector, ensayos reales y revisión constante.',
        price: 340,
        details: ['12 sesiones privadas · 60 min', 'Docente asignado', 'Notas y tareas en tu portal'],
      },
      {
        id: 'sample-c-3',
        badge: 'Exámenes',
        meta: 'IELTS / TOEFL',
        title: 'Preparación de Exámenes',
        description:
          'Estrategias puntuales, corrección escrita y simulacros orales con retroalimentación experta.',
        price: 260,
        details: ['8 sesiones · 75 min / sesión', 'Diagnóstico inicial incluido', 'Rúbrica detallada'],
      },
    ] as SampleOffer[],
    ctaTitle: '¿No sabes qué nivel elegir todavía?',
    ctaSub:
      'Crea tu perfil en un par de minutos para agendar una nivelación cercana, o ingresa a tu portal de clases.',
    ctaPrimary: 'Iniciar Nivelación',
    ctaSecondary: 'Acceso Estudiantes',
    footerQuickLinks: 'Enlaces',
    footerContact: 'Ubicación y Contacto',
    footerPortal: 'Ingresar al Portal',
    footerMapsLabel: 'Ver en Google Maps',
  },
};

function getProgramIcon(iconName?: string) {
  switch (iconName) {
    case 'briefcase':
      return <Briefcase className="h-6 w-6" aria-hidden="true" />;
    case 'monitor':
      return <MonitorPlay className="h-6 w-6" aria-hidden="true" />;
    case 'presentation':
      return <Presentation className="h-6 w-6" aria-hidden="true" />;
    case 'coffee':
      return <Coffee className="h-6 w-6" aria-hidden="true" />;
    case 'phone':
      return <Phone className="h-6 w-6" aria-hidden="true" />;
    case 'building':
      return <Building2 className="h-6 w-6" aria-hidden="true" />;
    case 'sparkles':
      return <Target className="h-6 w-6" aria-hidden="true" />;
    case 'users':
    default:
      return <Users className="h-6 w-6" aria-hidden="true" />;
  }
}

function getFeatureIcon(iconName?: FeatureIconName) {
  switch (iconName) {
    case 'clock':
      return <Clock className="h-5 w-5" aria-hidden="true" />;
    case 'check':
      return <CheckCircle className="h-5 w-5" aria-hidden="true" />;
    case 'message':
      return <MessageSquare className="h-5 w-5" aria-hidden="true" />;
    case 'book':
      return <BookOpen className="h-5 w-5" aria-hidden="true" />;
    case 'award':
      return <Award className="h-5 w-5" aria-hidden="true" />;
    case 'globe':
      return <Globe className="h-5 w-5" aria-hidden="true" />;
    case 'users':
      return <Users className="h-5 w-5" aria-hidden="true" />;
    case 'sparkles':
      return <Sparkles className="h-5 w-5" aria-hidden="true" />;
    case 'target':
      return <Target className="h-5 w-5" aria-hidden="true" />;
    case 'graduation':
    default:
      return <GraduationCap className="h-5 w-5" aria-hidden="true" />;
  }
}

export default function LandingPage() {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [offeringTab, setOfferingTab] = useState<'group' | 'coaching'>('group');
  const [lang, setLang] = useState<'en' | 'fr' | 'es'>('en');
  const [loadingTimedOut, setLoadingTimedOut] = useState(false);
  const [isHeaderStuck, setIsHeaderStuck] = useState(false);
  const headerSentinelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sentinel = headerSentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsHeaderStuck(!entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  const { content: landingContent } = useLandingSettings();
  const { config: businessConfig } = useBusinessSettings();

  const t = translations[lang];
  const brandColorHsl = hexToHsl(
    landingContent.brandColor || businessConfig.business.brandColor || '#2563eb'
  );
  const activeLogoUrl = landingContent.logoUrl || businessConfig.business.logoUrl;

  const resolveText = (
    customVal: string | undefined,
    defaultEn: string | undefined,
    localizedVal: string,
    allowEmpty = false
  ) => {
    if (lang === 'en') {
      if (customVal !== undefined) {
        return allowEmpty ? customVal : customVal.trim() ? customVal : localizedVal;
      }
      return localizedVal;
    }
    if (customVal !== undefined && customVal.trim() !== (defaultEn || '').trim()) {
      return allowEmpty ? customVal : customVal.trim() ? customVal : localizedVal;
    }
    return localizedVal;
  };

  const showProgramsSection = landingContent.showProgramsSection !== false;
  const showExperienceSection = landingContent.showExperienceSection !== false;
  const showCoursesSection = landingContent.showCoursesSection !== false;
  const showCtaBanner = landingContent.showCtaBanner !== false;
  const showHeroStats = landingContent.showHeroStats !== false;
  const showSampleCoursesWhenEmpty = landingContent.showSampleCoursesWhenEmpty !== false;

  const navEnrollLabel = resolveText(
    landingContent.navEnrollLabel,
    DEFAULT_LANDING_CONTENT.navEnrollLabel,
    t.btnEnroll
  );
  const activeHeroTitle1 = resolveText(
    landingContent.heroTitle1,
    DEFAULT_LANDING_CONTENT.heroTitle1,
    t.heroTitle1
  );
  const activeHeroTitle2 = resolveText(
    landingContent.heroTitle2,
    DEFAULT_LANDING_CONTENT.heroTitle2,
    t.heroTitle2
  );
  const activeHeroSub = resolveText(
    landingContent.heroSub,
    DEFAULT_LANDING_CONTENT.heroSub,
    t.heroSub
  );
  const heroPrimaryCta = resolveText(
    landingContent.heroPrimaryCta,
    DEFAULT_LANDING_CONTENT.heroPrimaryCta,
    t.heroPrimaryCta
  );
  const heroSecondaryCta = resolveText(
    landingContent.heroSecondaryCta,
    DEFAULT_LANDING_CONTENT.heroSecondaryCta,
    t.heroSecondaryCta
  );
  const heroImageUrl =
    landingContent.heroImageUrl?.trim() || '/images/hero-english-center.jpg';
  const heroCardTitle = resolveText(
    landingContent.heroCardTitle,
    DEFAULT_LANDING_CONTENT.heroCardTitle,
    t.heroCardTitle,
    true
  );
  const heroCardSub = resolveText(
    landingContent.heroCardSub,
    DEFAULT_LANDING_CONTENT.heroCardSub,
    t.heroCardSub,
    true
  );
  const heroCardBadge = resolveText(
    landingContent.heroCardBadge,
    DEFAULT_LANDING_CONTENT.heroCardBadge,
    t.heroCardBadge,
    true
  );
  const showHeroPhotoCard = Boolean(heroCardTitle.trim() || heroCardSub.trim());

  const heroStatsModified =
    JSON.stringify(landingContent.heroStats || []) !==
    JSON.stringify(DEFAULT_LANDING_CONTENT.heroStats || []);
  const displayedHeroStats =
    lang === 'en' || heroStatsModified
      ? landingContent.heroStats && landingContent.heroStats.length > 0
        ? landingContent.heroStats
        : t.heroStats
      : t.heroStats;

  const displayedPrograms: { id: string; title: string; description: string; icon?: string }[] =
    landingContent.spaces && landingContent.spaces.length > 0
      ? landingContent.spaces
      : [
          {
            id: 'prog_1',
            title: landingContent.space1Title || DEFAULT_SPACES[0].title,
            description: landingContent.space1Desc || DEFAULT_SPACES[0].description,
            icon: 'users',
          },
          {
            id: 'prog_2',
            title: landingContent.space2Title || DEFAULT_SPACES[1].title,
            description: landingContent.space2Desc || DEFAULT_SPACES[1].description,
            icon: 'briefcase',
          },
          {
            id: 'prog_3',
            title: landingContent.space3Title || DEFAULT_SPACES[2].title,
            description: landingContent.space3Desc || DEFAULT_SPACES[2].description,
            icon: 'monitor',
          },
        ];

  const programsEyebrow = resolveText(
    landingContent.programsEyebrow,
    DEFAULT_LANDING_CONTENT.programsEyebrow,
    t.programsEyebrow,
    true
  );
  const programsTitle = resolveText(
    landingContent.programsTitle,
    DEFAULT_LANDING_CONTENT.programsTitle,
    t.programsTitle
  );
  const programsSub = resolveText(
    landingContent.programsSub,
    DEFAULT_LANDING_CONTENT.programsSub,
    t.programsSub
  );
  const programCtaLabel = resolveText(
    landingContent.programCtaLabel,
    DEFAULT_LANDING_CONTENT.programCtaLabel,
    t.programCta
  );

  const featuresEyebrow = resolveText(
    landingContent.featuresEyebrow,
    DEFAULT_LANDING_CONTENT.featuresEyebrow,
    t.featuresEyebrow,
    true
  );
  const featuresTitle = resolveText(
    landingContent.featuresTitle,
    DEFAULT_LANDING_CONTENT.featuresTitle,
    t.featuresTitle
  );
  const featuresSub = resolveText(
    landingContent.featuresSub,
    DEFAULT_LANDING_CONTENT.featuresSub,
    t.featuresSub
  );
  const coachingImageUrl =
    landingContent.coachingImageUrl?.trim() || '/images/coaching-session.jpg';
  const journeyTitle = resolveText(
    landingContent.journeyTitle,
    DEFAULT_LANDING_CONTENT.journeyTitle,
    t.journeyTitle
  );

  const journeyModified =
    JSON.stringify(landingContent.journeySteps || []) !==
    JSON.stringify(DEFAULT_LANDING_CONTENT.journeySteps || []);
  const displayedJourneySteps =
    lang === 'en' || journeyModified
      ? landingContent.journeySteps && landingContent.journeySteps.length > 0
        ? landingContent.journeySteps
        : t.journeySteps
      : t.journeySteps;

  const featuresModified =
    JSON.stringify(landingContent.features || []) !==
    JSON.stringify(DEFAULT_LANDING_CONTENT.features || []);
  const displayedFeatures =
    lang === 'en' || featuresModified
      ? landingContent.features && landingContent.features.length > 0
        ? landingContent.features
        : t.featuresItems
      : t.featuresItems;

  const coursesEyebrow = resolveText(
    landingContent.coursesEyebrow,
    DEFAULT_LANDING_CONTENT.coursesEyebrow,
    t.coursesEyebrow,
    true
  );
  const coursesTitle = resolveText(
    landingContent.coursesTitle,
    DEFAULT_LANDING_CONTENT.coursesTitle,
    t.coursesTitle
  );
  const coursesSub = resolveText(
    landingContent.coursesSub,
    DEFAULT_LANDING_CONTENT.coursesSub,
    t.coursesSub
  );
  const tabGroupLabel = resolveText(
    landingContent.tabGroupLabel,
    DEFAULT_LANDING_CONTENT.tabGroupLabel,
    t.tabGroup
  );
  const tabCoachingLabel = resolveText(
    landingContent.tabCoachingLabel,
    DEFAULT_LANDING_CONTENT.tabCoachingLabel,
    t.tabCoaching
  );
  const enrollCtaLabel = resolveText(
    landingContent.enrollCtaLabel,
    DEFAULT_LANDING_CONTENT.enrollCtaLabel,
    t.enrollCta
  );

  const ctaTitle = resolveText(
    landingContent.ctaTitle,
    DEFAULT_LANDING_CONTENT.ctaTitle,
    t.ctaTitle
  );
  const ctaSub = resolveText(landingContent.ctaSub, DEFAULT_LANDING_CONTENT.ctaSub, t.ctaSub);
  const ctaPrimaryLabel = resolveText(
    landingContent.ctaPrimaryLabel,
    DEFAULT_LANDING_CONTENT.ctaPrimaryLabel,
    t.ctaPrimary
  );
  const ctaSecondaryLabel = resolveText(
    landingContent.ctaSecondaryLabel,
    DEFAULT_LANDING_CONTENT.ctaSecondaryLabel,
    t.ctaSecondary
  );

  const activeFooterTagline =
    landingContent.footerTagline?.trim() || businessConfig.business.tagline;

  const firestore = useFirestore();
  const isMockFirebase = firebaseConfig.projectId === 'mock-project-id-for-build';

  useEffect(() => {
    if (isMockFirebase) {
      setLoadingTimedOut(true);
      return;
    }
    const timer = window.setTimeout(() => setLoadingTimedOut(true), 2200);
    return () => window.clearTimeout(timer);
  }, [isMockFirebase]);

  const productsQuery = useMemoFirebase(
    () =>
      !isMockFirebase && firestore
        ? query(collection(firestore, 'saleableItems'), orderBy('price', 'asc'))
        : null,
    [firestore, isMockFirebase]
  );
  const coursesQuery = useMemoFirebase(
    () => (!isMockFirebase && firestore ? query(collection(firestore, 'courses')) : null),
    [firestore, isMockFirebase]
  );

  const { data: products, isLoading: isLoadingProducts } = useCollection<Product>(productsQuery);
  const { data: courses, isLoading: isLoadingCourses } = useCollection<Course>(coursesQuery);

  const openGroupCourses = (courses || []).filter(
    (c) => c.status === 'active' && c.type === 'group'
  );
  const publicPackages = (products || []).filter((p) => {
    if (p.isActive === false || p.isPublic === false) return false;
    if (offeringTab === 'group') return p.category === 'Group Course';
    return p.category === '1-on-1 Coaching' || p.category === 'Exam Fee';
  });

  const scrollToSection = (id: string) => {
    setIsMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const showLoading =
    !isMockFirebase && (isLoadingProducts || isLoadingCourses) && !loadingTimedOut;

  const sampleOffers =
    offeringTab === 'group' ? t.sampleGroupOffers : t.sampleCoachingOffers;

  const langBadge = lang.toUpperCase();
  const needsHeroTitleSpace =
    Boolean(activeHeroTitle1) && !activeHeroTitle1.endsWith(' ') && Boolean(activeHeroTitle2);

  return (
    <div
      className="min-h-screen bg-[#FAF8F5] text-slate-900 font-body selection:bg-primary/15 selection:text-slate-900"
      style={{ '--primary': brandColorHsl } as React.CSSProperties}
    >
      <DynamicHead />

      {/* STATE-AWARE STICKY HEADER */}
      <div ref={headerSentinelRef} aria-hidden="true" className="h-px w-full pointer-events-none" />
      <header className={cn('site-sticky-header', isHeaderStuck && 'is-stuck')}>
        <nav className="site-sticky-header-inner" aria-label="Primary navigation">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5">
            <div className="flex items-center justify-between gap-4">
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="flex items-center gap-3 min-w-0 text-left group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              >
                {activeLogoUrl ? (
                  <img
                    src={activeLogoUrl}
                    alt={businessConfig.business.name}
                    className="h-9 max-w-[140px] w-auto object-contain rounded-lg shrink-0"
                  />
                ) : (
                  <Logo className="shrink-0 transition-transform duration-200 group-hover:scale-[1.03]" />
                )}
                <span className="font-display font-semibold text-lg sm:text-xl tracking-tight text-slate-900 min-w-0 truncate">
                  {businessConfig.business.name}
                </span>
              </button>

              <div className="hidden lg:flex items-center gap-7 shrink-0">
                {showProgramsSection && (
                  <button
                    type="button"
                    onClick={() => scrollToSection('programs')}
                    className="whitespace-nowrap text-sm font-medium text-stone-600 hover:text-slate-900 transition-colors py-1.5"
                  >
                    {t.navPrograms}
                  </button>
                )}
                {showExperienceSection && (
                  <button
                    type="button"
                    onClick={() => scrollToSection('features')}
                    className="whitespace-nowrap text-sm font-medium text-stone-600 hover:text-slate-900 transition-colors py-1.5"
                  >
                    {t.navFeatures}
                  </button>
                )}
                {showCoursesSection && (
                  <button
                    type="button"
                    onClick={() => scrollToSection('courses')}
                    className="whitespace-nowrap text-sm font-medium text-stone-600 hover:text-slate-900 transition-colors py-1.5"
                  >
                    {t.navCourses}
                  </button>
                )}
              </div>

              <div className="hidden lg:flex items-center gap-3 shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Select language"
                      className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/90 bg-white/85 hover:bg-white px-3 py-1.5 min-h-[2.375rem] text-xs font-semibold text-stone-700 transition-colors shadow-sm"
                    >
                      <Globe className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                      <span>{langBadge}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[140px]">
                    <DropdownMenuItem
                      onClick={() => setLang('en')}
                      className={lang === 'en' ? 'bg-stone-100 font-semibold' : ''}
                    >
                      English
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setLang('fr')}
                      className={lang === 'fr' ? 'bg-stone-100 font-semibold' : ''}
                    >
                      Français
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => setLang('es')}
                      className={lang === 'es' ? 'bg-stone-100 font-semibold' : ''}
                    >
                      Español
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <Link
                  href="/login"
                  className="whitespace-nowrap inline-flex items-center justify-center rounded-full px-4 py-2 min-h-[2.5rem] text-sm font-semibold text-slate-700 hover:text-slate-900 hover:bg-stone-200/60 transition-colors"
                >
                  {t.navLogin}
                </Link>

                <Link
                  href="/signup"
                  className="whitespace-nowrap inline-flex items-center justify-center gap-1.5 rounded-full bg-primary text-primary-foreground px-5 py-2.5 min-h-[2.625rem] text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity"
                >
                  <span>{navEnrollLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="flex lg:hidden items-center gap-2 shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Select language"
                      className="inline-flex items-center gap-1.5 rounded-full border border-stone-200/90 bg-white/85 px-2.5 py-1.5 min-h-[2.375rem] text-xs font-semibold text-stone-700"
                    >
                      <Globe className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                      <span>{langBadge}</span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setLang('en')}>English</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLang('fr')}>Français</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setLang('es')}>Español</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <button
                  type="button"
                  onClick={() => setIsMenuOpen((prev) => !prev)}
                  aria-label="Toggle navigation menu"
                  aria-expanded={isMenuOpen}
                  className="inline-flex items-center justify-center rounded-full p-2 min-h-[2.5rem] min-w-[2.5rem] text-slate-800 hover:bg-stone-200/60 transition-colors"
                >
                  {isMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </div>
            </div>
          </div>

          {isMenuOpen && (
            <div className="lg:hidden border-t border-stone-200/80 bg-white/95 backdrop-blur-md px-4 sm:px-6 pt-3 pb-5 space-y-2 shadow-lg">
              {showProgramsSection && (
                <button
                  type="button"
                  onClick={() => scrollToSection('programs')}
                  className="block w-full text-left px-3 py-2.5 rounded-xl font-medium text-slate-700 hover:bg-stone-100 transition-colors"
                >
                  {t.navPrograms}
                </button>
              )}
              {showExperienceSection && (
                <button
                  type="button"
                  onClick={() => scrollToSection('features')}
                  className="block w-full text-left px-3 py-2.5 rounded-xl font-medium text-slate-700 hover:bg-stone-100 transition-colors"
                >
                  {t.navFeatures}
                </button>
              )}
              {showCoursesSection && (
                <button
                  type="button"
                  onClick={() => scrollToSection('courses')}
                  className="block w-full text-left px-3 py-2.5 rounded-xl font-medium text-slate-700 hover:bg-stone-100 transition-colors"
                >
                  {t.navCourses}
                </button>
              )}
              <div className="pt-3 flex flex-col sm:flex-row gap-2.5 border-t border-stone-200/80">
                <Link
                  href="/login"
                  onClick={() => setIsMenuOpen(false)}
                  className="flex-1 inline-flex items-center justify-center rounded-full border border-stone-300 bg-white px-5 py-2.5 min-h-[2.75rem] text-sm font-semibold text-slate-800 hover:bg-stone-50"
                >
                  {t.navLoginFull}
                </Link>
                <Link
                  href="/signup"
                  onClick={() => setIsMenuOpen(false)}
                  className="flex-1 inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-5 py-2.5 min-h-[2.75rem] text-sm font-semibold shadow-sm"
                >
                  <span>{navEnrollLabel}</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          )}
        </nav>
      </header>

      <main>
        {/* EDITORIAL SPLIT HERO */}
        <section className="relative overflow-hidden pt-10 pb-16 sm:pt-14 sm:pb-24 lg:pt-16 lg:pb-28">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div
              className="absolute -top-28 right-[-8%] h-[32rem] w-[32rem] rounded-full blur-3xl opacity-30"
              style={{
                background: 'radial-gradient(circle, hsl(var(--primary) / 0.35), transparent 70%)',
              }}
            />
            <div
              className="absolute bottom-[-8rem] left-[-6%] h-[26rem] w-[26rem] rounded-full blur-3xl opacity-65"
              style={{ background: 'radial-gradient(circle, #EAE0CD, transparent 70%)' }}
            />
          </div>

          <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
              <div className="lg:col-span-6 space-y-6 text-center lg:text-left">
                <h1
                  className="font-display font-semibold tracking-[-0.025em] text-slate-900 leading-[1.08] text-balance-heading"
                  style={{ fontSize: 'clamp(2.25rem, 1.55rem + 2.4vw, 3.85rem)' }}
                >
                  {activeHeroTitle1}
                  {needsHeroTitleSpace ? ' ' : ''}
                  <span className="italic font-medium text-primary">{activeHeroTitle2}</span>
                </h1>

                <p className="text-base sm:text-lg text-stone-600 leading-relaxed max-w-[54ch] mx-auto lg:mx-0 text-pretty-copy">
                  {activeHeroSub}
                </p>

                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3.5 pt-1">
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-7 py-3.5 min-h-[3rem] text-sm sm:text-base font-semibold shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
                  >
                    <span>{heroPrimaryCta}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  {showCoursesSection && (
                    <button
                      type="button"
                      onClick={() => scrollToSection('courses')}
                      className="inline-flex items-center justify-center gap-2 rounded-full bg-white/90 hover:bg-white border border-stone-300/90 text-slate-800 px-7 py-3.5 min-h-[3rem] text-sm sm:text-base font-semibold shadow-sm transition-colors whitespace-nowrap"
                    >
                      <span>{heroSecondaryCta}</span>
                    </button>
                  )}
                </div>

                {showHeroStats && displayedHeroStats.length > 0 && (
                  <div
                    className={cn(
                      'pt-5 border-t border-stone-200/80 grid gap-4 max-w-lg mx-auto lg:mx-0 text-left',
                      displayedHeroStats.length === 1
                        ? 'grid-cols-1'
                        : displayedHeroStats.length === 2
                          ? 'grid-cols-2'
                          : 'grid-cols-3'
                    )}
                  >
                    {displayedHeroStats.map((stat) => (
                      <div key={stat.id}>
                        <div className="font-display font-semibold text-base sm:text-lg text-slate-900">
                          {stat.title}
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5">{stat.subtitle}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6">
                <div className="relative rounded-[2rem] overflow-hidden bg-stone-200 shadow-[0_24px_60px_-20px_rgba(21,29,41,0.22)] ring-1 ring-stone-900/5">
                  <img
                    src={heroImageUrl}
                    alt={t.heroImageAlt}
                    width={1200}
                    height={896}
                    {...({ fetchPriority: 'high' } as Record<string, string>)}
                    className="w-full h-auto aspect-[4/3] object-cover block"
                  />
                  {showHeroPhotoCard && (
                    <>
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/35 to-transparent"
                      />
                      <div className="absolute inset-x-4 bottom-4 sm:inset-x-6 sm:bottom-6 bg-white/[0.93] backdrop-blur-md rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-lg border border-white/80 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Sparkles className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div className="min-w-0">
                            {heroCardTitle.trim() && (
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {heroCardTitle}
                              </p>
                            )}
                            {heroCardSub.trim() && (
                              <p className="text-xs text-stone-600 truncate">{heroCardSub}</p>
                            )}
                          </div>
                        </div>
                        {heroCardBadge.trim() && (
                          <span className="shrink-0 hidden sm:inline-flex items-center rounded-full bg-primary/10 text-primary px-3 py-1 text-xs font-semibold">
                            {heroCardBadge}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* LEARNING PROGRAMS */}
        {showProgramsSection && (
          <section id="programs" className="py-20 sm:py-24 bg-[#FAF8F5]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-2xl mx-auto mb-14 space-y-3 reveal-on-scroll">
                {programsEyebrow.trim() && (
                  <span className="inline-flex items-center rounded-full bg-primary/10 text-primary px-3.5 py-1 text-xs font-semibold">
                    {programsEyebrow}
                  </span>
                )}
                <h2
                  className="font-display font-semibold tracking-tight text-slate-900 text-balance-heading"
                  style={{ fontSize: 'clamp(1.75rem, 1.35rem + 1.4vw, 2.5rem)' }}
                >
                  {programsTitle}
                </h2>
                <p className="text-stone-600 leading-relaxed max-w-[58ch] mx-auto text-pretty-copy">
                  {programsSub}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                {displayedPrograms.map((item) => (
                  <Card
                    key={item.id}
                    className="reveal-on-scroll rounded-3xl bg-white border-stone-200/80 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-[transform,box-shadow] duration-300 flex flex-col justify-between"
                  >
                    <CardContent className="p-8 space-y-5 flex-1 flex flex-col justify-between">
                      <div className="space-y-4">
                        <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center">
                          {getProgramIcon(item.icon)}
                        </div>
                        <h3 className="font-display text-xl font-semibold text-slate-900">
                          {item.title}
                        </h3>
                        <p className="text-sm text-stone-600 leading-relaxed text-pretty-copy">
                          {item.description}
                        </p>
                      </div>
                      {showCoursesSection && (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={() => scrollToSection('courses')}
                            className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:opacity-80 transition-opacity"
                          >
                            <span>{programCtaLabel}</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* CENTER EXPERIENCE & LEARNER JOURNEY */}
        {showExperienceSection && (
          <section
            id="features"
            className="py-20 sm:py-24 bg-[#F3EFE6]/80 border-y border-stone-200/70"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                <div className="lg:col-span-5 space-y-6 reveal-on-scroll">
                  <div className="rounded-[1.75rem] overflow-hidden bg-stone-200 shadow-lg ring-1 ring-stone-900/5">
                    <img
                      src={coachingImageUrl}
                      alt={t.coachingImageAlt}
                      width={1200}
                      height={896}
                      loading="lazy"
                      className="w-full h-auto aspect-[4/3] object-cover block"
                    />
                  </div>

                  {displayedJourneySteps.length > 0 && (
                    <div className="rounded-3xl bg-white/95 border border-stone-200/80 p-6 sm:p-7 shadow-sm space-y-4">
                      <h3 className="font-display font-semibold text-lg text-slate-900">
                        {journeyTitle}
                      </h3>
                      <ol className="space-y-4">
                        {displayedJourneySteps.map((step) => (
                          <li key={step.id} className="flex items-start gap-3.5">
                            <span className="inline-flex items-center justify-center rounded-xl bg-primary/10 text-primary font-display font-semibold text-xs px-2.5 py-1.5 shrink-0">
                              {step.num}
                            </span>
                            <div className="space-y-0.5">
                              <div className="text-sm font-semibold text-slate-900">{step.title}</div>
                              <p className="text-xs text-stone-600 leading-relaxed text-pretty-copy">
                                {step.desc}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ol>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-8 reveal-on-scroll">
                  <div className="space-y-3">
                    {featuresEyebrow.trim() && (
                      <span className="inline-flex items-center rounded-full bg-white border border-stone-200/90 text-stone-700 px-3.5 py-1 text-xs font-semibold shadow-sm">
                        {featuresEyebrow}
                      </span>
                    )}
                    <h2
                      className="font-display font-semibold tracking-tight text-slate-900 text-balance-heading"
                      style={{ fontSize: 'clamp(1.75rem, 1.35rem + 1.4vw, 2.5rem)' }}
                    >
                      {featuresTitle}
                    </h2>
                    <p className="text-stone-600 leading-relaxed max-w-[58ch] text-pretty-copy">
                      {featuresSub}
                    </p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {displayedFeatures.map((feat) => (
                      <div
                        key={feat.id}
                        className="rounded-2xl bg-white/95 border border-stone-200/80 p-5 shadow-sm flex items-start gap-3.5"
                      >
                        <div className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          {getFeatureIcon(feat.icon)}
                        </div>
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                            {feat.title}
                          </h3>
                          <p className="text-xs text-stone-600 leading-relaxed text-pretty-copy">
                            {feat.desc}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* OPEN CLASSES & TUITION PLANS */}
        {showCoursesSection && (
          <section id="courses" className="py-20 sm:py-24 bg-[#FAF8F5]">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="text-center max-w-2xl mx-auto mb-10 space-y-3 reveal-on-scroll">
                {coursesEyebrow.trim() && (
                  <span className="inline-flex items-center rounded-full bg-primary/10 text-primary px-3.5 py-1 text-xs font-semibold">
                    {coursesEyebrow}
                  </span>
                )}
                <h2
                  className="font-display font-semibold tracking-tight text-slate-900 text-balance-heading"
                  style={{ fontSize: 'clamp(1.75rem, 1.35rem + 1.4vw, 2.5rem)' }}
                >
                  {coursesTitle}
                </h2>
                <p className="text-stone-600 leading-relaxed max-w-[58ch] mx-auto text-pretty-copy">
                  {coursesSub}
                </p>
              </div>

              <div className="flex justify-center mb-10">
                <div
                  role="tablist"
                  aria-label="Course format filter"
                  className="inline-flex flex-wrap justify-center gap-1 bg-stone-200/75 p-1.5 rounded-full border border-stone-300/60"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={offeringTab === 'group'}
                    onClick={() => setOfferingTab('group')}
                    className={cn(
                      'px-5 py-2.5 min-h-[2.625rem] rounded-full text-sm font-semibold transition-all whitespace-nowrap',
                      offeringTab === 'group'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-stone-600 hover:text-slate-900'
                    )}
                  >
                    {tabGroupLabel}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={offeringTab === 'coaching'}
                    onClick={() => setOfferingTab('coaching')}
                    className={cn(
                      'px-5 py-2.5 min-h-[2.625rem] rounded-full text-sm font-semibold transition-all whitespace-nowrap',
                      offeringTab === 'coaching'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-stone-600 hover:text-slate-900'
                    )}
                  >
                    {tabCoachingLabel}
                  </button>
                </div>
              </div>

              {showLoading ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" aria-label="Loading courses" />
                </div>
              ) : offeringTab === 'group' && openGroupCourses.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                  {openGroupCourses.map((course) => (
                    <Card
                      key={course.id}
                      className="rounded-3xl bg-white border-stone-200/85 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-[transform,box-shadow] duration-300 flex flex-col justify-between"
                    >
                      <CardContent className="p-7 space-y-5 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary/10 text-primary">
                            {course.level}
                          </span>
                          <span className="text-xs text-stone-500 font-medium inline-flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                            {t.startLabel}: {course.startDate}
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          <h3 className="font-display text-xl font-semibold text-slate-900">
                            {course.title}
                          </h3>
                          {course.description && (
                            <p className="text-sm text-stone-600 leading-relaxed line-clamp-2 text-pretty-copy">
                              {course.description}
                            </p>
                          )}
                        </div>
                        <div className="font-display text-3xl font-semibold text-slate-900">
                          {formatMoney(course.tuitionFee, businessConfig)}
                        </div>
                        <ul className="text-xs text-stone-600 space-y-2 pt-3 border-t border-stone-200/80">
                          <li className="flex items-center gap-2">
                            <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                            <span>
                              {course.totalSessions} {t.sessionsLabel} · {course.sessionDurationMinutes}{' '}
                              {t.minsLabel}
                            </span>
                          </li>
                          {course.endDate && (
                            <li className="flex items-center gap-2">
                              <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              <span>
                                {t.endsLabel}: {course.endDate}
                              </span>
                            </li>
                          )}
                          {course.teacherName && (
                            <li className="flex items-center gap-2">
                              <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              <span>
                                {t.instructorLabel}: {course.teacherName}
                              </span>
                            </li>
                          )}
                        </ul>
                      </CardContent>
                      <div className="p-7 pt-0">
                        <Link
                          href="/signup"
                          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-5 py-3 min-h-[2.75rem] text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity"
                        >
                          <span>{enrollCtaLabel}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : publicPackages.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                  {publicPackages.map((plan) => (
                    <Card
                      key={plan.id}
                      className="rounded-3xl bg-white border-stone-200/85 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-[transform,box-shadow] duration-300 flex flex-col justify-between"
                    >
                      <CardContent className="p-7 space-y-5 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary/10 text-primary">
                            {plan.category}
                          </span>
                          {plan.level && (
                            <span className="text-xs font-medium text-stone-500">{plan.level}</span>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <h3 className="font-display text-xl font-semibold text-slate-900">
                            {plan.name}
                          </h3>
                          {plan.description && (
                            <p className="text-sm text-stone-600 leading-relaxed text-pretty-copy">
                              {plan.description}
                            </p>
                          )}
                        </div>
                        <div className="font-display text-3xl font-semibold text-slate-900">
                          {formatMoney(plan.price, businessConfig)}
                        </div>
                        <ul className="text-xs text-stone-600 space-y-2 pt-3 border-t border-stone-200/80">
                          {plan.defaultSessions && (
                            <li className="flex items-center gap-2">
                              <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              <span>
                                {plan.defaultSessions} {t.sessionsLabel}
                              </span>
                            </li>
                          )}
                          {plan.sessionDurationMinutes && (
                            <li className="flex items-center gap-2">
                              <CheckCircle className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              <span>
                                {plan.sessionDurationMinutes} {t.minsLabel}
                              </span>
                            </li>
                          )}
                        </ul>
                      </CardContent>
                      <div className="p-7 pt-0">
                        <Link
                          href={`/signup?product=${plan.id}`}
                          className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-5 py-3 min-h-[2.75rem] text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity"
                        >
                          <span>{enrollCtaLabel}</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </Card>
                  ))}
                </div>
              ) : showSampleCoursesWhenEmpty ? (
                <div className="space-y-7">
                  <div className="flex justify-center">
                    <div className="inline-flex items-center gap-2 rounded-full bg-stone-100 border border-stone-200/90 px-4 py-1.5 text-xs font-medium text-stone-600">
                      <span className="font-semibold text-primary">{t.sampleBadge}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.sampleNote}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-7">
                    {sampleOffers.map((offer) => (
                      <Card
                        key={offer.id}
                        className="rounded-3xl bg-white border-stone-200/85 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-[transform,box-shadow] duration-300 flex flex-col justify-between"
                      >
                        <CardContent className="p-7 space-y-5 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold px-3 py-1 rounded-full bg-primary/10 text-primary">
                              {offer.badge}
                            </span>
                            <span className="text-xs text-stone-500 font-medium">{offer.meta}</span>
                          </div>
                          <div className="space-y-1.5">
                            <h3 className="font-display text-xl font-semibold text-slate-900">
                              {offer.title}
                            </h3>
                            <p className="text-sm text-stone-600 leading-relaxed text-pretty-copy">
                              {offer.description}
                            </p>
                          </div>
                          <div className="font-display text-3xl font-semibold text-slate-900">
                            {formatMoney(offer.price, businessConfig)}
                          </div>
                          <ul className="text-xs text-stone-600 space-y-2 pt-3 border-t border-stone-200/80">
                            {offer.details.map((detail, index) => (
                              <li key={index} className="flex items-center gap-2">
                                <CheckCircle
                                  className="h-3.5 w-3.5 text-primary shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{detail}</span>
                              </li>
                            ))}
                          </ul>
                        </CardContent>
                        <div className="p-7 pt-0">
                          <Link
                            href="/signup"
                            className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-5 py-3 min-h-[2.75rem] text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity"
                          >
                            <span>{enrollCtaLabel}</span>
                            <ArrowRight className="h-4 w-4" aria-hidden="true" />
                          </Link>
                        </div>
                      </Card>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-3xl bg-white border border-stone-200/85 p-10 text-center max-w-xl mx-auto space-y-4">
                  <p className="text-stone-600 text-pretty-copy">{t.noCourses}</p>
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-6 py-3 min-h-[2.75rem] text-sm font-semibold shadow-sm hover:opacity-95 transition-opacity"
                  >
                    <span>{enrollCtaLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </section>
        )}

        {/* WARM INVITING CLOSING CALL TO ACTION */}
        {showCtaBanner && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
            <div className="reveal-on-scroll relative rounded-[2rem] bg-[#16202E] text-white p-8 sm:p-12 lg:p-14 overflow-hidden shadow-[0_24px_60px_-20px_rgba(18,24,33,0.4)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full blur-3xl opacity-35"
                style={{
                  background: 'radial-gradient(circle, hsl(var(--primary) / 0.7), transparent 70%)',
                }}
              />
              <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="max-w-xl space-y-3">
                  <h2
                    className="font-display font-semibold tracking-tight text-white text-balance-heading"
                    style={{ fontSize: 'clamp(1.65rem, 1.3rem + 1.2vw, 2.35rem)' }}
                  >
                    {ctaTitle}
                  </h2>
                  <p className="text-stone-300 leading-relaxed text-pretty-copy">{ctaSub}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3.5 shrink-0">
                  <Link
                    href="/signup"
                    className="inline-flex items-center justify-center gap-2 rounded-full bg-primary text-primary-foreground px-7 py-3.5 min-h-[3rem] text-sm sm:text-base font-semibold shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
                  >
                    <span>{ctaPrimaryLabel}</span>
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/login"
                    className="inline-flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-white px-7 py-3.5 min-h-[3rem] text-sm sm:text-base font-semibold transition-colors whitespace-nowrap"
                  >
                    {ctaSecondaryLabel}
                  </Link>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* REFINED NATURAL FOOTER */}
      <footer className="bg-[#121821] text-stone-400 py-14 text-left">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-10 pb-10 border-b border-stone-800/90">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                {activeLogoUrl ? (
                  <img
                    src={activeLogoUrl}
                    alt={businessConfig.business.name}
                    className="h-8 max-w-[160px] w-auto object-contain rounded-lg bg-white/10 p-1 shrink-0"
                  />
                ) : (
                  <Logo className="bg-white/10 border-white/15 text-white shrink-0" />
                )}
                <span className="font-display font-semibold text-xl tracking-tight text-white">
                  {businessConfig.business.name}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-stone-400 max-w-sm text-pretty-copy">
                {activeFooterTagline}
              </p>
              <div className="flex items-center gap-4 pt-1">
                {landingContent.socialFacebook && (
                  <a
                    href={landingContent.socialFacebook}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Facebook"
                    className="text-stone-400 hover:text-white transition-colors"
                  >
                    <Facebook className="h-5 w-5" />
                  </a>
                )}
                {landingContent.socialInstagram && (
                  <a
                    href={landingContent.socialInstagram}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="Instagram"
                    className="text-stone-400 hover:text-white transition-colors"
                  >
                    <Instagram className="h-5 w-5" />
                  </a>
                )}
                {landingContent.socialLinkedin && (
                  <a
                    href={landingContent.socialLinkedin}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="LinkedIn"
                    className="text-stone-400 hover:text-white transition-colors"
                  >
                    <Linkedin className="h-5 w-5" />
                  </a>
                )}
              </div>
            </div>

            <div>
              <h3 className="font-display text-white font-semibold text-base mb-4">
                {t.footerQuickLinks}
              </h3>
              <ul className="space-y-2.5 text-sm">
                {showProgramsSection && (
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('programs')}
                      className="hover:text-white transition-colors"
                    >
                      {t.navPrograms}
                    </button>
                  </li>
                )}
                {showExperienceSection && (
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('features')}
                      className="hover:text-white transition-colors"
                    >
                      {t.navFeatures}
                    </button>
                  </li>
                )}
                {showCoursesSection && (
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('courses')}
                      className="hover:text-white transition-colors"
                    >
                      {t.navCourses}
                    </button>
                  </li>
                )}
                <li>
                  <Link href="/signup" className="hover:text-white transition-colors">
                    {navEnrollLabel}
                  </Link>
                </li>
                <li>
                  <Link href="/login" className="hover:text-white transition-colors">
                    {t.footerPortal}
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h3 className="font-display text-white font-semibold text-base mb-4">
                {t.footerContact}
              </h3>
              <ul className="space-y-3 text-sm">
                {businessConfig.business.address && (
                  <li className="flex items-start gap-2.5">
                    <MapPin className="w-4 h-4 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{businessConfig.business.address}</span>
                  </li>
                )}
                {businessConfig.business.phone && (
                  <li className="flex items-center gap-2.5">
                    <Phone className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <a
                      href={`tel:${businessConfig.business.phone}`}
                      className="hover:text-white transition-colors"
                    >
                      {businessConfig.business.phone}
                    </a>
                  </li>
                )}
                {businessConfig.business.email && (
                  <li className="flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                    <a
                      href={`mailto:${businessConfig.business.email}`}
                      className="hover:text-white transition-colors"
                    >
                      {businessConfig.business.email}
                    </a>
                  </li>
                )}
                {landingContent.googleMapsUrl && (
                  <li className="pt-1">
                    <a
                      href={landingContent.googleMapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-primary hover:underline font-medium"
                    >
                      <span>{t.footerMapsLabel}</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div className="pt-6 text-xs text-stone-500 flex flex-col sm:flex-row justify-between items-center gap-2">
            <span>
              &copy; {new Date().getFullYear()} {businessConfig.business.legalName}. All rights
              reserved.
            </span>
            <span>{businessConfig.business.country}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
