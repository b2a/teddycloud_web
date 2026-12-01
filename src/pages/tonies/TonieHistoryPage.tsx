import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import BreadcrumbWrapper, {
    StyledContent,
    StyledLayout,
    StyledSider,
} from "../../components/common/StyledComponents";
import { ToniesSubNav } from "../../components/tonies/ToniesSubNav";
import { TonieHistoryList } from "../../components/tonies/history/TonieHistoryList";

export const TonieHistoryPage = () => {
    const { t } = useTranslation();

    return (
        <>
            <StyledSider>
                <ToniesSubNav />
            </StyledSider>
            <StyledLayout>
                <BreadcrumbWrapper
                    items={[
                        { title: <Link to="/">{t("home.navigationTitle")}</Link> },
                        { title: <Link to="/tonies">{t("tonies.navigationTitle")}</Link> },
                        {
                            title: t("tonies.history.navigationTitle", {
                                defaultValue: "Historie",
                            }),
                        },
                    ]}
                />
                <StyledContent>
                    <h1>
                        {t("tonies.history.title", {
                            defaultValue: "Tonie-Historie",
                        })}
                    </h1>
                    <TonieHistoryList />
                </StyledContent>
            </StyledLayout>
        </>
    );
};
